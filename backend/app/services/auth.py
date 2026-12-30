from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.models.user_account import UserAccount
from app.models.user_session import UserSession
from app.schemas.auth import UserSummary

password_hash = PasswordHash.recommended()
BOOTSTRAP_ADMIN_LOCK_ID = 110011
SESSION_TOUCH_INTERVAL_SECONDS = 60


class AuthError(Exception):
    pass


class RegistrationConflictError(AuthError):
    pass


class InvalidCredentialsError(AuthError):
    pass


class InactiveAccountError(AuthError):
    pass


def normalize_username(value: str) -> str:
    return value.strip()


def to_user_summary(user: UserAccount) -> UserSummary:
    return UserSummary(
        id=user.id,
        username=user.username,
        is_admin=user.is_admin,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
    )


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False
    try:
        return password_hash.verify(password, hashed_password)
    except (UnknownHashError, ValueError):
        return False


def hash_session_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _now() -> datetime:
    return datetime.now(UTC)


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _build_session_expiry(now: datetime | None = None) -> datetime:
    settings = get_settings()
    reference = now or _now()
    return reference + timedelta(hours=settings.session_ttl_hours)


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def _acquire_bootstrap_admin_lock(db: Session) -> None:
    bind = db.get_bind()
    if bind.dialect.name != "postgresql":
        return
    db.execute(text("SELECT pg_advisory_xact_lock(:lock_id)"), {"lock_id": BOOTSTRAP_ADMIN_LOCK_ID})


def has_any_registered_users(db: Session) -> bool:
    return (db.scalar(select(func.count()).select_from(UserAccount)) or 0) > 0


def _should_assign_bootstrap_admin(db: Session) -> bool:
    _acquire_bootstrap_admin_lock(db)
    return not has_any_registered_users(db)


def _create_session(
    db: Session, user: UserAccount, now: datetime | None = None
) -> tuple[UserSession, str]:
    issued_at = now or _now()
    raw_token = generate_session_token()
    session = UserSession(
        user_id=user.id,
        session_token_hash=hash_session_token(raw_token),
        last_seen_at=issued_at,
        expires_at=_build_session_expiry(issued_at),
    )
    db.add(session)
    return session, raw_token


def register_user(db: Session, username: str, password: str) -> tuple[UserAccount, str]:
    normalized_username = normalize_username(username)
    existing = db.scalar(select(UserAccount).where(UserAccount.username == normalized_username))
    if existing is not None:
        raise RegistrationConflictError("Username already exists.")

    now = _now()
    user = UserAccount(
        username=normalized_username,
        password_hash=hash_password(password),
        is_admin=_should_assign_bootstrap_admin(db),
        is_active=True,
        last_login_at=now,
    )
    db.add(user)

    try:
        db.flush()
        _, raw_token = _create_session(db, user, now=now)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise RegistrationConflictError("Username already exists.") from exc

    db.refresh(user)
    return user, raw_token


def verify_user_credentials(db: Session, username: str, password: str) -> UserAccount | None:
    """Verify credentials for stateless HTTP Basic auth without creating a session."""
    normalized_username = normalize_username(username)
    if not normalized_username or not password:
        return None
    user = db.scalar(select(UserAccount).where(UserAccount.username == normalized_username))
    if user is None or not user.is_active or not verify_password(password, user.password_hash):
        return None
    return user


def create_user_session(db: Session, user: UserAccount) -> tuple[UserAccount, str]:
    """Create a DB-backed session for an already authenticated user account."""
    now = _now()
    user.last_login_at = now
    _, raw_token = _create_session(db, user, now=now)
    db.commit()
    db.refresh(user)
    return user, raw_token


def login_user(db: Session, username: str, password: str) -> tuple[UserAccount, str]:
    normalized_username = normalize_username(username)
    user = db.scalar(select(UserAccount).where(UserAccount.username == normalized_username))
    if user is None or not verify_password(password, user.password_hash):
        raise InvalidCredentialsError("Invalid credentials.")
    if not user.is_active:
        raise InactiveAccountError("Account is disabled.")

    return create_user_session(db, user)


def _revoke_session_record(
    session: UserSession,
    *,
    reason: str,
    when: datetime | None = None,
) -> None:
    session.revoked_at = when or _now()
    session.revoke_reason = reason


def revoke_session_token(db: Session, session_token: str, reason: str = "logout") -> None:
    session = db.scalar(
        select(UserSession).where(
            UserSession.session_token_hash == hash_session_token(session_token)
        )
    )
    if session is None or session.revoked_at is not None:
        return
    _revoke_session_record(session, reason=reason)
    db.commit()


def revoke_user_sessions(
    db: Session,
    user_id,
    *,
    reason: str,
    exclude_session_id=None,
) -> int:
    sessions = list(
        db.scalars(
            select(UserSession).where(
                UserSession.user_id == user_id,
                UserSession.revoked_at.is_(None),
            )
        )
    )
    revoked_count = 0
    for session in sessions:
        if exclude_session_id is not None and session.id == exclude_session_id:
            continue
        _revoke_session_record(session, reason=reason)
        revoked_count += 1
    if revoked_count > 0:
        db.commit()
    return revoked_count


def get_authenticated_user_by_token(db: Session, session_token: str) -> UserAccount | None:
    now = _now()
    session = db.scalar(
        select(UserSession)
        .where(UserSession.session_token_hash == hash_session_token(session_token))
        .options(selectinload(UserSession.user))
    )
    if session is None:
        return None

    if session.revoked_at is not None:
        return None

    expires_at = _ensure_utc(session.expires_at)
    if expires_at <= now:
        _revoke_session_record(session, reason="expired", when=now)
        db.commit()
        return None

    user = session.user
    if user is None or not user.is_active:
        _revoke_session_record(session, reason="account_disabled", when=now)
        db.commit()
        return None

    last_seen_at = _ensure_utc(session.last_seen_at)
    if abs((now - last_seen_at).total_seconds()) >= SESSION_TOUCH_INTERVAL_SECONDS:
        session.last_seen_at = now
        db.commit()

    return user
