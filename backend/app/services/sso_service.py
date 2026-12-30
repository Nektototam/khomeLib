from __future__ import annotations

import logging
from dataclasses import dataclass

import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.user_account import UserAccount
from app.services import auth as auth_service

logger = logging.getLogger(__name__)


class SsoNotConfiguredError(RuntimeError):
    """Raised when Pasparto SSO URL or API key is not configured or unavailable."""


class SsoInvalidCodeError(RuntimeError):
    """Raised when Pasparto rejects the one-time SSO authorization code."""


class SsoUpstreamError(RuntimeError):
    """Raised when exchanging the SSO code with Pasparto fails due to network or upstream error."""


@dataclass(slots=True)
class SsoIdentity:
    id: str
    email: str
    is_admin: bool = False
    display_name: str | None = None


async def exchange_code_with_pasparto(
    code: str,
    *,
    client: httpx.AsyncClient | None = None,
) -> SsoIdentity:
    """Exchange a one-time SSO authorization code with Pasparto using X-API-Key."""
    settings = get_settings()
    base_url = settings.pasparto_base_url.strip()
    api_key = settings.pasparto_api_key.strip()
    if not base_url or not api_key:
        raise SsoNotConfiguredError("Вход через Pasparto не настроен на сервере.")

    url = f"{base_url.rstrip('/')}/api/v1/auth/sso/exchange"
    payload = {"code": code.strip(), "app_name": "aristotle"}
    headers = {"X-API-Key": api_key}

    try:
        if client is not None:
            resp = await client.post(url, headers=headers, json=payload)
        else:
            async with httpx.AsyncClient(timeout=settings.pasparto_sso_timeout_seconds) as own:
                resp = await own.post(url, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        logger.warning("Pasparto SSO exchange request failed: %s", type(exc).__name__)
        raise SsoUpstreamError(
            "Не удалось связаться с Pasparto. Войдите по логину и паролю."
        ) from exc

    if resp.status_code == 401:
        logger.warning("Pasparto SSO exchange rejected code with 401")
        raise SsoInvalidCodeError(
            "Код входа Pasparto недействителен или истёк. Попробуйте войти снова."
        )

    if resp.status_code == 503:
        logger.warning("Pasparto SSO exchange returned 503")
        raise SsoNotConfiguredError("Pasparto SSO временно недоступен.")

    if resp.status_code >= 400:
        logger.warning("Pasparto SSO exchange returned unexpected status %s", resp.status_code)
        raise SsoUpstreamError(
            "Не удалось связаться с Pasparto. Войдите по логину и паролю."
        )

    try:
        body = resp.json()
        user_data = body.get("user") if isinstance(body, dict) else None
        raw_email = user_data.get("email") if isinstance(user_data, dict) else None
        raw_id = user_data.get("id") if isinstance(user_data, dict) else None
    except ValueError as exc:
        logger.warning("Pasparto SSO exchange returned invalid JSON")
        raise SsoUpstreamError(
            "Не удалось связаться с Pasparto. Войдите по логину и паролю."
        ) from exc

    if not isinstance(raw_email, str) or not raw_email.strip() or not isinstance(raw_id, str):
        logger.warning("Pasparto SSO exchange response missing user identity fields")
        raise SsoUpstreamError(
            "Не удалось связаться с Pasparto. Войдите по логину и паролю."
        )

    raw_display_name = user_data.get("display_name") if isinstance(user_data, dict) else None
    display_name = (
        raw_display_name.strip()
        if isinstance(raw_display_name, str) and raw_display_name.strip()
        else None
    )
    return SsoIdentity(
        id=raw_id,
        email=raw_email.strip().lower(),
        is_admin=bool(user_data.get("is_admin", False)) if isinstance(user_data, dict) else False,
        display_name=display_name,
    )


def _resolve_existing_sso_user(db: Session, identity: SsoIdentity) -> UserAccount | None:
    email = identity.email.strip().lower()
    by_email = db.scalar(select(UserAccount).where(func.lower(UserAccount.username) == email))
    if by_email is not None:
        return by_email

    if identity.is_admin:
        default_username = get_settings().pasparto_sso_default_username.strip()
        if default_username:
            by_default = db.scalar(
                select(UserAccount).where(
                    func.lower(UserAccount.username) == default_username.lower()
                )
            )
            if by_default is not None:
                return by_default

        # Reuse the sole active admin so the owner keeps existing reading progress and notes.
        active_admins = list(
            db.scalars(
                select(UserAccount)
                .where(UserAccount.is_admin.is_(True), UserAccount.is_active.is_(True))
                .limit(2)
            )
        )
        if len(active_admins) == 1:
            return active_admins[0]

    return None


def login_or_provision_sso_user(db: Session, identity: SsoIdentity) -> tuple[UserAccount, str]:
    """Resolve or auto-provision a local Aristotle account and issue a DB session token."""
    user = _resolve_existing_sso_user(db, identity)
    if user is None:
        email = identity.email.strip().lower()
        # "!" is an unusable password hash so SSO-only accounts cannot be accessed by password.
        user = UserAccount(
            username=email,
            password_hash="!",
            is_admin=identity.is_admin,
            is_active=True,
        )
        db.add(user)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(UserAccount).where(func.lower(UserAccount.username) == email))
            if user is None:
                raise

    if not user.is_active:
        raise auth_service.InactiveAccountError("Account is disabled.")

    return auth_service.create_user_session(db, user)
