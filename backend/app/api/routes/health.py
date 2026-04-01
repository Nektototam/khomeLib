from datetime import UTC, datetime

from fastapi import APIRouter

from app.schemas.common import HealthResponse

router = APIRouter()


@router.get("/health/live", response_model=HealthResponse)
def live() -> HealthResponse:
    return HealthResponse(status="ok", service="khomelib-backend", timestamp=datetime.now(UTC))


@router.get("/health/ready", response_model=HealthResponse)
def ready() -> HealthResponse:
    return HealthResponse(status="ok", service="khomelib-backend", timestamp=datetime.now(UTC))
