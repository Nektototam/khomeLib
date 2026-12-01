"""Query helpers for scan jobs: list/get, overlap, and root resolution."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.transactions import commit_and_refresh
from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanQueuePayload, ScanRequest
from app.services.scan_jobs.errors import (
    ACTIVE_SCAN_JOB_STATUSES,
    ScanJobConflictError,
    ScanJobNotFoundError,
    ScanJobTargetNotFoundError,
)


def build_scan_request_for_job(
    model: ScanJob,
    *,
    fallback: ScanQueuePayload | None = None,
) -> ScanRequest:
    raw_payload = model.request_payload_json
    if isinstance(raw_payload, Mapping) and raw_payload:
        try:
            return ScanRequest.model_validate(raw_payload)
        except Exception as exc:  # pragma: no cover - defensive path
            raise ScanJobConflictError(
                "Scan job cannot be resumed because its original request payload is invalid."
            ) from exc

    if fallback is not None:
        return ScanRequest(
            storage_root_ids=fallback.storage_root_ids,
            mode=fallback.mode,
            max_files=fallback.max_files,
            max_archive_members_per_archive=fallback.max_archive_members_per_archive,
        )

    raise ScanJobConflictError(
        "Scan job cannot be resumed because its original request payload is unavailable."
    )

def get_scan_job_target_root_ids(
    db: Session,
    model: ScanJob,
    *,
    fallback: ScanQueuePayload | None = None,
) -> set[UUID]:
    try:
        request = build_scan_request_for_job(model, fallback=fallback)
        storage_roots = resolve_scan_roots(db, request.storage_root_ids)
        target_root_ids = {storage_root.id for storage_root in storage_roots}
        if target_root_ids:
            return target_root_ids
    except (ScanJobConflictError, ScanJobTargetNotFoundError):
        pass

    if model.storage_root_id is not None:
        return {model.storage_root_id}
    return set()

def _scan_targets_overlap(db: Session, model: ScanJob, target_root_ids: set[UUID]) -> bool:
    if not target_root_ids:
        return False
    return bool(get_scan_job_target_root_ids(db, model).intersection(target_root_ids))

def find_overlapping_active_scan_jobs(
    db: Session,
    *,
    target_root_ids: set[UUID],
    exclude_job_id: UUID | None = None,
) -> list[ScanJob]:
    if not target_root_ids:
        return []

    stmt = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status.in_(ACTIVE_SCAN_JOB_STATUSES),
    )
    active_jobs = list(db.scalars(stmt))
    conflicting_jobs: list[ScanJob] = []

    for scan_job in active_jobs:
        if exclude_job_id is not None and scan_job.id == exclude_job_id:
            continue
        if _scan_targets_overlap(db, scan_job, target_root_ids):
            conflicting_jobs.append(scan_job)

    return conflicting_jobs

def resolve_scan_roots(db: Session, requested_root_ids: list[UUID]) -> list[StorageRoot]:
    if requested_root_ids:
        storage_roots = list(
            db.scalars(select(StorageRoot).where(StorageRoot.id.in_(requested_root_ids)))
        )
        existing_root_ids = {storage_root.id for storage_root in storage_roots}
        missing_root_ids = [
            root_id
            for root_id in requested_root_ids
            if root_id not in existing_root_ids
        ]
        if missing_root_ids:
            raise ScanJobTargetNotFoundError()
        storage_roots.sort(key=lambda storage_root: requested_root_ids.index(storage_root.id))
        return storage_roots

    return list(
        db.scalars(
            select(StorageRoot)
            .where(StorageRoot.is_enabled.is_(True))
            .order_by(StorageRoot.priority.asc(), StorageRoot.name.asc())
        )
    )

def list_scan_jobs(
    db: Session,
    *,
    status: str | None = None,
    storage_root_id: UUID | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[ScanJob], int]:
    from app.services.scan_jobs.reconciliation import (
        reconcile_orphaned_queued_scan_jobs,
        reconcile_pending_scan_job_controls,
        reconcile_queued_scan_job_duplicates,
        reconcile_scan_job_health,
    )

    reconcile_pending_scan_job_controls(db)
    reconcile_scan_job_health(db)
    reconcile_queued_scan_job_duplicates(db)
    reconcile_orphaned_queued_scan_jobs(db)
    filters = [ScanJob.archived_at.is_(None)]
    if status is not None:
        filters.append(ScanJob.status == status)
    if storage_root_id is not None:
        filters.append(ScanJob.storage_root_id == storage_root_id)

    total = int(db.scalar(select(func.count(ScanJob.id)).where(*filters)) or 0)
    stmt: Select[tuple[ScanJob]] = (
        select(ScanJob)
        .where(*filters)
        .order_by(ScanJob.started_at.desc())
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(stmt)), total

def get_scan_job(db: Session, job_id: UUID) -> ScanJob:
    from app.services.scan_jobs.reconciliation import (
        mark_scan_job_stale,
        reconcile_orphaned_queued_scan_jobs,
        reconcile_pending_scan_job_controls,
        reconcile_queued_scan_job_duplicates,
        reconcile_scan_job_health,
    )

    reconcile_pending_scan_job_controls(db)
    reconcile_scan_job_health(db)
    reconcile_queued_scan_job_duplicates(db)
    reconcile_orphaned_queued_scan_jobs(db)
    stmt = select(ScanJob).where(ScanJob.id == job_id, ScanJob.archived_at.is_(None))
    job = db.scalar(stmt)
    if job is None:
        raise ScanJobNotFoundError()
    if mark_scan_job_stale(db, job):
        commit_and_refresh(db, job)
    return job

def list_ingest_events(
    db: Session,
    *,
    content_file_id: UUID | None = None,
    status: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[IngestEvent], int]:
    filters: list[Any] = []
    if content_file_id is not None:
        filters.append(IngestEvent.content_file_id == content_file_id)
    if status is not None:
        filters.append(IngestEvent.status == status)

    total = int(db.scalar(select(func.count(IngestEvent.id)).where(*filters)) or 0)
    stmt: Select[tuple[IngestEvent]] = (
        select(IngestEvent)
        .where(*filters)
        .order_by(IngestEvent.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(stmt)), total
