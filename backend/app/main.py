import asyncio
import logging
import re
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.api.router import api_router
from app.api.routes.opds import router as opds_router
from app.core.config import get_settings
from app.core.logging import configure_logging, request_log_context
from app.core.version import get_product_version
from app.schemas.common import ErrorDetails, ErrorResponse, HealthResponse
from app.services import ai as ai_service

settings = get_settings()
configure_logging("backend")
logger = logging.getLogger(__name__)
REQUEST_ID_HEADER = "X-Request-ID"
_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")


def _resolve_request_id(request: Request) -> str:
    request_id = request.headers.get(REQUEST_ID_HEADER, "").strip()
    if request_id and _REQUEST_ID_PATTERN.fullmatch(request_id):
        return request_id
    return str(uuid4())


@asynccontextmanager
async def lifespan(_: FastAPI):
    runtime_settings = get_settings()
    logger.info(
        "Backend API starting (env=%s, api_prefix=%s, log_dir=%s)",
        runtime_settings.env,
        runtime_settings.api_prefix,
        runtime_settings.resolved_log_dir,
    )
    try:
        await asyncio.to_thread(ai_service.warmup_chat_provider)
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


@app.middleware("http")
async def correlation_middleware(request: Request, call_next):
    request_id = _resolve_request_id(request)
    request.state.request_id = request_id
    started_at = perf_counter()

    with request_log_context(request_id):
        try:
            response = await call_next(request)
        except Exception:
            duration_ms = int((perf_counter() - started_at) * 1000)
            logger.exception(
                "HTTP request failed method=%s path=%s duration_ms=%s",
                request.method,
                request.url.path,
                duration_ms,
            )
            raise

        duration_ms = int((perf_counter() - started_at) * 1000)
        response.headers[REQUEST_ID_HEADER] = request_id
        logger.info(
            "HTTP request completed method=%s path=%s status=%s duration_ms=%s",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
        )
        return response


@app.exception_handler(HTTPException)
async def structured_http_exception_handler(
    request: Request,
    exc: HTTPException,
) -> JSONResponse:
    if isinstance(exc.detail, dict):
        try:
            error_details = ErrorDetails.model_validate(exc.detail)
        except ValidationError:
            return await http_exception_handler(request, exc)

        payload = ErrorResponse(error=error_details)
        return JSONResponse(
            status_code=exc.status_code,
            content=payload.model_dump(mode="json"),
            headers=exc.headers,
        )

    return await http_exception_handler(request, exc)


@app.get("/", tags=["root"])
def root() -> HealthResponse:
    runtime_settings = get_settings()
    return HealthResponse(
        status="ok",
        service=runtime_settings.app_name,
        version=get_product_version(),
        timestamp=datetime.now(UTC),
    )
