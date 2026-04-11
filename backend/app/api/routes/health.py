from datetime import UTC, datetime

from fastapi import APIRouter, Response, status

from app.core.config import get_settings
from app.core.runtime_health import get_runtime_readiness_report
from app.core.version import get_product_version
from app.schemas.common import HealthCheckStatus, HealthResponse, ReadinessResponse

router = APIRouter()


@router.get("/health/live", response_model=HealthResponse)
def live() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=get_product_version(),
        timestamp=datetime.now(UTC),
    )


@router.get("/health/ready", response_model=ReadinessResponse)
def ready(response: Response) -> ReadinessResponse:
    settings = get_settings()
    readiness = get_runtime_readiness_report()
    if not readiness.is_ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return ReadinessResponse(
        status="ok" if readiness.is_ready else "degraded",
        service=settings.app_name,
        version=get_product_version(),
        timestamp=datetime.now(UTC),
        checks={
            name: HealthCheckStatus(
                status=check.status,
                detail=check.detail,
                error_type=check.error_type,
            )
            for name, check in readiness.checks.items()
        },
    )
