from datetime import UTC, datetime

from fastapi import FastAPI

from app.api.router import api_router
from app.api.routes.opds import router as opds_router
from app.core.config import get_settings
from app.schemas.common import HealthResponse

settings = get_settings()
app = FastAPI(title=settings.app_name, debug=settings.debug, version="0.1.0")
app.include_router(api_router, prefix=settings.api_prefix)
app.include_router(opds_router, prefix="/opds/v1", tags=["opds"])


@app.get("/", response_model=HealthResponse, tags=["root"])
def root() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        timestamp=datetime.now(UTC),
    )
