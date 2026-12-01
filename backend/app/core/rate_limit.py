"""Redis-backed fixed-window rate limiting helpers for public & expensive endpoints."""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status

from app.core.auth import get_current_user, get_current_user_detached
from app.core.config import get_settings
from app.models.user_account import UserAccount
from app.services import scan_queue

logger = logging.getLogger(__name__)
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]
CurrentUserDetached = Annotated[UserAccount, Depends(get_current_user_detached)]

_FIXED_WINDOW_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  return {current, tonumber(ARGV[1])}
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
"""


def get_rate_limit_client_key(request: Request, user: UserAccount | None = None) -> str:
    if user is not None:
        return f"user:{user.id}"

    forwarded_for = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded_for:
        first_hop = forwarded_for.split(",", maxsplit=1)[0].strip()
        if first_hop:
            return f"ip:{first_hop}"

    client_host = request.client.host if request.client and request.client.host else "unknown"
    return f"ip:{client_host}"


def enforce_rate_limit(
    request: Request,
    *,
    scope: str,
    limit: int,
    window_seconds: int,
    user: UserAccount | None = None,
) -> None:
    settings = get_settings()
    if not settings.rate_limit_enabled:
        return

    client_key = get_rate_limit_client_key(request, user=user)
    redis_key = f"khomelib:ratelimit:{scope}:{client_key}"

    try:
        redis_client = scan_queue.get_redis_client()
        if hasattr(redis_client, "eval"):
            raw_result = redis_client.eval(_FIXED_WINDOW_LUA, 1, redis_key, str(window_seconds))
            count = int(raw_result[0])
            ttl = int(raw_result[1])
        else:
            count = int(redis_client.incr(redis_key))
            if count == 1 and hasattr(redis_client, "expire"):
                redis_client.expire(redis_key, window_seconds)
            ttl = (
                int(redis_client.ttl(redis_key))
                if hasattr(redis_client, "ttl")
                else window_seconds
            )
    except Exception as exc:
        # Fail open on transient Redis outage so legitimate traffic is never blackholed.
        logger.warning("Rate limit backend unavailable for scope=%s: %s", scope, exc)
        return

    if count > limit:
        retry_after = str(max(ttl, 1))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please try again later.",
            headers={"Retry-After": retry_after},
        )


def rate_limit_auth(request: Request) -> None:
    settings = get_settings()
    enforce_rate_limit(
        request,
        scope="auth",
        limit=settings.rate_limit_auth_requests,
        window_seconds=settings.rate_limit_auth_window_seconds,
    )


def rate_limit_ai(
    request: Request,
    current_user: CurrentUser,
) -> None:
    settings = get_settings()
    enforce_rate_limit(
        request,
        scope="ai",
        limit=settings.rate_limit_ai_requests,
        window_seconds=settings.rate_limit_ai_window_seconds,
        user=current_user,
    )


def rate_limit_ai_detached(
    request: Request,
    current_user: CurrentUserDetached,
) -> None:
    settings = get_settings()
    enforce_rate_limit(
        request,
        scope="ai",
        limit=settings.rate_limit_ai_requests,
        window_seconds=settings.rate_limit_ai_window_seconds,
        user=current_user,
    )


def rate_limit_search(
    request: Request,
    current_user: CurrentUser,
) -> None:
    settings = get_settings()
    enforce_rate_limit(
        request,
        scope="search",
        limit=settings.rate_limit_search_requests,
        window_seconds=settings.rate_limit_search_window_seconds,
        user=current_user,
    )


def rate_limit_export(
    request: Request,
    current_user: CurrentUser,
) -> None:
    settings = get_settings()
    enforce_rate_limit(
        request,
        scope="export",
        limit=settings.rate_limit_export_requests,
        window_seconds=settings.rate_limit_export_window_seconds,
        user=current_user,
    )
