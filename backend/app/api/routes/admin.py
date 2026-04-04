from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.auth import verify_admin_credentials
from app.db import get_db
from app.schemas.admin_users import UpdateAdminUserRequest, UserListResponse
from app.schemas.admin import (
    ArchiveTerminalScanJobsRequest,
    ArchiveTerminalScanJobsResponse,
    EmbeddingBackfillRequest,
    EmbeddingBackfillResponse,
    IngestEventDto,
    ScanEnqueueResponse,
    ScanJobDto,
    ScanRequest,
)
from app.schemas.common import PaginatedResponse
from app.schemas.auth import UserSummary
from app.services import admin as admin_service
from app.services import auth as auth_service
from app.services import users as users_service

router = APIRouter(dependencies=[Depends(verify_admin_credentials)])
DbSession = Annotated[Session, Depends(get_db)]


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
    try:
        return admin_service.enqueue_pending_embeddings(db, payload.limit)
    except admin_service.EmbeddingQueueUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Embedding queue is unavailable.",
        ) from exc


@router.get("/scan-jobs", response_model=PaginatedResponse[ScanJobDto])
def list_scan_jobs(
    limit: int = 20,
    offset: int = 0,
    job_status: str | None = Query(default=None, alias="status"),
    storage_root_id: UUID | None = None,
    db: DbSession = None,
) -> PaginatedResponse[ScanJobDto]:
    items = [
        admin_service.to_dto(item)
        for item in admin_service.list_scan_jobs(
            db,
            status=job_status,
            storage_root_id=storage_root_id,
        )
    ]
    return PaginatedResponse[ScanJobDto](
        items=items[offset : offset + limit],
        total=len(items),
        limit=limit,
        offset=offset,
    )


@router.post(
    "/scan-jobs/archive-terminal",
    response_model=ArchiveTerminalScanJobsResponse,
)
def archive_terminal_scan_jobs(
    payload: ArchiveTerminalScanJobsRequest,
    db: DbSession = None,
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
def get_scan_job(job_id: UUID, db: DbSession = None) -> ScanJobDto:
    try:
        job = admin_service.get_scan_job(db, job_id)
    except admin_service.ScanJobNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan job not found.",
        ) from exc
    return admin_service.to_dto(job)


@router.post("/scan-jobs/{job_id}/cancel", response_model=ScanJobDto)
def cancel_scan_job(job_id: UUID, db: DbSession = None) -> ScanJobDto:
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
def pause_scan_job(job_id: UUID, db: DbSession = None) -> ScanJobDto:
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
def resume_scan_job(job_id: UUID, db: DbSession = None) -> ScanJobDto:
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
def delete_scan_job(job_id: UUID, db: DbSession = None) -> Response:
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
    limit: int = 20,
    offset: int = 0,
    content_file_id: UUID | None = None,
    event_status: str | None = Query(default=None, alias="status"),
    db: DbSession = None,
) -> PaginatedResponse[IngestEventDto]:
    items = [
        admin_service.to_ingest_event_dto(item)
        for item in admin_service.list_ingest_events(
            db,
            content_file_id=content_file_id,
            status=event_status,
        )
    ]
    return PaginatedResponse[IngestEventDto](
        items=items[offset : offset + limit],
        total=len(items),
        limit=limit,
        offset=offset,
    )


@router.get("/users", response_model=UserListResponse)
def list_users(
    limit: int = 100,
    offset: int = 0,
    db: DbSession = None,
) -> UserListResponse:
    items, total = users_service.list_users(db, limit=limit, offset=offset)
    return UserListResponse(
        items=[auth_service.to_user_summary(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.patch("/users/{user_id}", response_model=UserSummary)
def update_user(
    user_id: UUID,
    payload: UpdateAdminUserRequest,
    db: DbSession = None,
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
