from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user_account import UserAccount
from app.services import auth as auth_service


class UserManagementError(Exception):
    pass


class UserNotFoundError(UserManagementError):
    pass


class LastAdminProtectionError(UserManagementError):
    pass


def _now() -> datetime:
    return datetime.now(UTC)


def list_users(db: Session, limit: int = 100, offset: int = 0) -> tuple[list[UserAccount], int]:
    total = db.scalar(select(func.count()).select_from(UserAccount)) or 0
    items = list(
        db.scalars(
            select(UserAccount)
            .order_by(UserAccount.created_at.asc(), UserAccount.username.asc())
            .limit(limit)
            .offset(offset)
        )
    )
    return items, int(total)


def get_user(db: Session, user_id: UUID) -> UserAccount | None:
    return db.get(UserAccount, user_id)


def count_active_admins(db: Session) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(UserAccount)
            .where(UserAccount.is_admin.is_(True), UserAccount.is_active.is_(True))
        )
        or 0
    )


def update_user(
    db: Session,
    user_id: UUID,
    *,
    is_active: bool | None = None,
    is_admin: bool | None = None,
) -> UserAccount:
    user = get_user(db, user_id)
    if user is None:
        raise UserNotFoundError("User not found.")

    next_is_active = user.is_active if is_active is None else is_active
    next_is_admin = user.is_admin if is_admin is None else is_admin

    if user.is_active and user.is_admin and not (next_is_active and next_is_admin):
        if count_active_admins(db) <= 1:
            raise LastAdminProtectionError("At least one active admin must remain.")

    if is_admin is not None:
        user.is_admin = is_admin

    if is_active is not None:
        user.is_active = is_active
        user.disabled_at = None if is_active else _now()

    if is_active is False:
        auth_service.revoke_user_sessions(db, user.id, reason="account_disabled")

    db.commit()
    db.refresh(user)
    return user
