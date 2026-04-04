from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.version import get_product_version
from app.schemas.common import HealthResponse

router = APIRouter()
settings = get_settings()


@router.get("/health/live", response_model=HealthResponse)
def live() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=get_product_version(),
        timestamp=datetime.now(UTC),
    )


@router.get("/health/ready", response_model=HealthResponse)
def ready() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=get_product_version(),
        timestamp=datetime.now(UTC),
    )
