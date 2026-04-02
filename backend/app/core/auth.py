"""HTTP Basic Auth dependency for admin endpoints.

Auth is enabled only when KHOMELIB_ADMIN_PASSWORD is set to a non-empty value.
When the password is empty (default), all admin routes are accessible without credentials.
"""

from __future__ import annotations

import secrets
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBasic, HTTPBasicCredentials

from app.core.config import get_settings

_security = HTTPBasic(auto_error=False)


def verify_admin_credentials(
    credentials: Annotated[HTTPBasicCredentials | None, Depends(_security)],
) -> None:
    """Verify admin HTTP Basic credentials if KHOMELIB_ADMIN_PASSWORD is configured."""
    settings = get_settings()
    if not settings.admin_password:
        # Auth disabled — KHOMELIB_ADMIN_PASSWORD not configured.
        return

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
