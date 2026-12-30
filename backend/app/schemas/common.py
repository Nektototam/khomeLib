from collections.abc import Callable
from datetime import datetime
from typing import Any, Literal

from fastapi import Query
from pydantic import BaseModel, Field

DEFAULT_PAGE_LIMIT = 20
MAX_PAGE_LIMIT = 100


class ErrorDetails(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    error: ErrorDetails


class PaginationParams(BaseModel):
    limit: int = Field(default=DEFAULT_PAGE_LIMIT, ge=1, le=MAX_PAGE_LIMIT)
    offset: int = Field(default=0, ge=0)


def build_error_detail(
    code: str,
    message: str,
    *,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return ErrorDetails(
        code=code,
        message=message,
        details=details or {},
    ).model_dump(mode="json")


def build_pagination_dependency(
    *,
    default_limit: int = DEFAULT_PAGE_LIMIT,
    max_limit: int = MAX_PAGE_LIMIT,
) -> Callable[..., PaginationParams]:
    def dependency(
        limit: int = Query(default=default_limit, ge=1, le=max_limit),
        offset: int = Query(default=0, ge=0),
    ) -> PaginationParams:
        return PaginationParams(limit=limit, offset=offset)

    return dependency


class PaginatedResponse[T](BaseModel):
    items: list[T]
    total: int
    limit: int
    offset: int


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    timestamp: datetime
    ai_usage_reporting_enabled: bool = False
    sso_enabled: bool = False
    pasparto_web_url: str | None = None


class HealthCheckStatus(BaseModel):
    status: Literal["ok", "error"]
    detail: str
    error_type: str | None = None


class ReadinessResponse(HealthResponse):
    status: Literal["ok", "degraded"]
    checks: dict[str, HealthCheckStatus] = Field(default_factory=dict)
