"""Auth helpers for session-backed user/admin access.

Admin access now prefers product sessions and keeps legacy HTTP Basic only as an
explicitly configured fallback for operator bootstrap/migration flows.
"""

from __future__ import annotations

import secrets
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import get_db
from app.models.user_account import UserAccount
from app.services import auth as auth_service

_security = HTTPBasic(auto_error=False)
DbSession = Annotated[Session, Depends(get_db)]


def get_session_cookie_value(request: Request) -> str | None:
    settings = get_settings()
    return request.cookies.get(settings.session_cookie_name)


def set_session_cookie(response: Response, session_token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.session_cookie_name,
        session_token,
        httponly=True,
        secure=settings.session_secure,
        samesite=settings.session_samesite,
        max_age=settings.session_ttl_hours * 3600,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        settings.session_cookie_name,
        path="/",
        secure=settings.session_secure,
        samesite=settings.session_samesite,
    )


def get_optional_current_user(request: Request, db: DbSession = None) -> UserAccount | None:
    session_token = get_session_cookie_value(request)
    if not session_token:
        return None

    return auth_service.get_authenticated_user_by_token(db, session_token)


def get_current_user(request: Request, db: DbSession = None) -> UserAccount:
    user = get_optional_current_user(request, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user


def get_current_admin_user(
    current_user: Annotated[UserAccount, Depends(get_current_user)],
) -> UserAccount:
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin role required.",
        )
    return current_user


def verify_admin_credentials(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials | None, Depends(_security)],
    db: DbSession = None,
) -> None:
    """Verify admin access using a product session or an explicit Basic-auth fallback."""
    settings = get_settings()

    if not auth_service.has_any_registered_users(db):
        return

    session_token = get_session_cookie_value(request)
    if session_token:
        user = get_optional_current_user(request, db)
        if user is not None and user.is_admin:
            return

    if not settings.admin_password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin authentication required.",
            headers={"WWW-Authenticate": "Basic"},
        )

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin authentication required.",
            headers={"WWW-Authenticate": "Basic"},
        )

    username_ok = secrets.compare_digest(
        credentials.username.encode("utf-8"),
        settings.admin_username.encode("utf-8"),
    )
    password_ok = secrets.compare_digest(
        credentials.password.encode("utf-8"),
        settings.admin_password.encode("utf-8"),
    )

    if not (username_ok and password_ok):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin credentials.",
            headers={"WWW-Authenticate": "Basic"},
        )
