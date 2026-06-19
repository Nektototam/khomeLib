from typing import Annotated, NoReturn
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.auth import verify_admin_credentials
from app.db import get_db
from app.schemas.admin import (
    ArchiveTerminalScanJobsRequest,
    ArchiveTerminalScanJobsResponse,
    EmbeddingBackfillRequest,
    EmbeddingBackfillResponse,
    EvalRunResponse,
    IngestEventDto,
    ScanEnqueueResponse,
    ScanJobDto,
    ScanRequest,
)
from app.schemas.admin_users import UpdateAdminUserRequest, UserListResponse
from app.schemas.auth import UserSummary
from app.schemas.common import (
    PaginatedResponse,
    PaginationParams,
    build_error_detail,
    build_pagination_dependency,
)
from app.services import admin as admin_service
from app.services import auth as auth_service
from app.services import users as users_service
from app.services.conversational.eval_service import run_conversational_eval_dtos

router = APIRouter(dependencies=[Depends(verify_admin_credentials)])
DbSession = Annotated[Session, Depends(get_db)]
DefaultPagination = Annotated[PaginationParams, Depends(build_pagination_dependency())]
UsersPagination = Annotated[
    PaginationParams,
    Depends(build_pagination_dependency(default_limit=100)),
]


def _raise_api_error(
    *,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> NoReturn:
    raise HTTPException(
        status_code=status_code,
        detail=build_error_detail(code, message, details=details),
    )


def _raise_scan_job_conflict(exc: admin_service.ScanJobConflictError) -> None:
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=exc.detail,
    ) from exc


@router.post("/scan", response_model=ScanEnqueueResponse, status_code=status.HTTP_202_ACCEPTED)
def start_scan(payload: ScanRequest, db: DbSession = None) -> ScanEnqueueResponse:
    try:
        job = admin_service.enqueue_scan_job(db, payload)
    except admin_service.ScanJobTargetNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more storage roots were not found.",
        ) from exc
    except admin_service.ScanJobConflictError as exc:
        _raise_scan_job_conflict(exc)
    except admin_service.ScanQueueUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scan queue is unavailable.",
        ) from exc
    return ScanEnqueueResponse(job_id=job.id, status=job.status)


@router.post(
    "/embeddings/backfill",
    response_model=EmbeddingBackfillResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def backfill_embeddings(
    payload: EmbeddingBackfillRequest,
    db: DbSession = None,
) -> EmbeddingBackfillResponse:
    return admin_service.enqueue_pending_embeddings(db, payload.limit)


@router.get("/scan-jobs", response_model=PaginatedResponse[ScanJobDto])
def list_scan_jobs(
    db: DbSession,
    pagination: DefaultPagination,
    job_status: str | None = Query(default=None, alias="status"),
    storage_root_id: UUID | None = None,
) -> PaginatedResponse[ScanJobDto]:
    jobs, total = admin_service.list_scan_jobs(
        db,
        status=job_status,
        storage_root_id=storage_root_id,
        limit=pagination.limit,
        offset=pagination.offset,
    )
    items = [
        admin_service.to_dto(item)
        for item in jobs
    ]
    return PaginatedResponse[ScanJobDto](
        items=items,
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.post(
    "/scan-jobs/archive-terminal",
    response_model=ArchiveTerminalScanJobsResponse,
)
def archive_terminal_scan_jobs(
    payload: ArchiveTerminalScanJobsRequest,
    db: DbSession,
) -> ArchiveTerminalScanJobsResponse:
    try:
        archived_count = admin_service.archive_terminal_scan_jobs(
            db,
            statuses=payload.statuses,
            storage_root_id=payload.storage_root_id,
        )
    except admin_service.ScanJobConflictError as exc:
        _raise_scan_job_conflict(exc)
    return ArchiveTerminalScanJobsResponse(archived_count=archived_count)


@router.get("/scan-jobs/{job_id}", response_model=ScanJobDto)
def get_scan_job(job_id: UUID, db: DbSession) -> ScanJobDto:
    try:
        job = admin_service.get_scan_job(db, job_id)
    except admin_service.ScanJobNotFoundError:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="scan_job_not_found",
            message="Scan job not found.",
            details={"job_id": str(job_id)},
        )
    return admin_service.to_dto(job)


@router.post("/scan-jobs/{job_id}/cancel", response_model=ScanJobDto)
def cancel_scan_job(job_id: UUID, db: DbSession) -> ScanJobDto:
    try:
        job = admin_service.request_cancel_scan_job(db, job_id)
    except admin_service.ScanJobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan job not found.",
        ) from exc
    except admin_service.ScanJobConflictError as exc:
        _raise_scan_job_conflict(exc)
    return admin_service.to_dto(job)


@router.post("/scan-jobs/{job_id}/pause", response_model=ScanJobDto)
def pause_scan_job(job_id: UUID, db: DbSession) -> ScanJobDto:
    try:
        job = admin_service.request_pause_scan_job(db, job_id)
    except admin_service.ScanJobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan job not found.",
        ) from exc
    except admin_service.ScanJobConflictError as exc:
        _raise_scan_job_conflict(exc)
    return admin_service.to_dto(job)


@router.post("/scan-jobs/{job_id}/resume", response_model=ScanJobDto)
def resume_scan_job(job_id: UUID, db: DbSession) -> ScanJobDto:
    try:
        job = admin_service.resume_scan_job(db, job_id)
    except admin_service.ScanJobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan job not found.",
        ) from exc
    except admin_service.ScanJobConflictError as exc:
        _raise_scan_job_conflict(exc)
    except admin_service.ScanQueueUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scan queue is unavailable.",
        ) from exc
    return admin_service.to_dto(job)


@router.delete("/scan-jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scan_job(job_id: UUID, db: DbSession) -> Response:
    try:
        admin_service.archive_scan_job(db, job_id)
    except admin_service.ScanJobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan job not found.",
        ) from exc
    except admin_service.ScanJobConflictError as exc:
        _raise_scan_job_conflict(exc)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/ingest-events", response_model=PaginatedResponse[IngestEventDto])
def list_ingest_events(
    db: DbSession,
    pagination: DefaultPagination,
    content_file_id: UUID | None = None,
    event_status: str | None = Query(default=None, alias="status"),
) -> PaginatedResponse[IngestEventDto]:
    events, total = admin_service.list_ingest_events(
        db,
        content_file_id=content_file_id,
        status=event_status,
        limit=pagination.limit,
        offset=pagination.offset,
    )
    items = [
        admin_service.to_ingest_event_dto(item)
        for item in events
    ]
    return PaginatedResponse[IngestEventDto](
        items=items,
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.get("/users", response_model=UserListResponse)
def list_users(
    db: DbSession,
    pagination: UsersPagination,
) -> UserListResponse:
    items, total = users_service.list_users(
        db,
        limit=pagination.limit,
        offset=pagination.offset,
    )
    return UserListResponse(
        items=[auth_service.to_user_summary(item) for item in items],
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.patch("/users/{user_id}", response_model=UserSummary)
def update_user(
    user_id: UUID,
    payload: UpdateAdminUserRequest,
    db: DbSession,
) -> UserSummary:
    try:
        user = users_service.update_user(
            db,
            user_id,
            is_active=payload.is_active,
            is_admin=payload.is_admin,
        )
    except users_service.UserNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except users_service.LastAdminProtectionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return auth_service.to_user_summary(user)


@router.post("/eval/conversational", response_model=EvalRunResponse)
async def run_conversational_eval_endpoint() -> EvalRunResponse:
    """Run the golden eval dataset through the LLM judge (admin only)."""
    result = await run_conversational_eval_dtos()
    return EvalRunResponse(**result)
