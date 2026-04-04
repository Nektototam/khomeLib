import logging
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI

from app.api.router import api_router
from app.api.routes.opds import router as opds_router
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.core.version import get_product_version
from app.schemas.common import HealthResponse

settings = get_settings()
configure_logging("backend")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info(
        "Backend API starting (env=%s, api_prefix=%s, log_dir=%s)",
        settings.env,
        settings.api_prefix,
        settings.resolved_log_dir,
    )
    try:
        yield
    finally:
        logger.info("Backend API shutting down")


app = FastAPI(
    title=settings.app_name,
    debug=settings.debug,
    version=get_product_version(),
    lifespan=lifespan,
)
app.include_router(api_router, prefix=settings.api_prefix)
app.include_router(opds_router, prefix="/opds/v1", tags=["opds"])


@app.get("/", response_model=HealthResponse, tags=["root"])
def root() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=get_product_version(),
        timestamp=datetime.now(UTC),
    )
