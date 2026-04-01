from __future__ import annotations

from uuid import UUID

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import IngestEventDto, ScanJobDto, ScanRequest
from app.services import ingestion


class ScanJobTargetNotFoundError(Exception):
    """Raised when one or more requested storage roots do not exist."""


class ScanJobNotFoundError(Exception):
    """Raised when a requested scan job does not exist."""



def to_dto(model: ScanJob) -> ScanJobDto:
    return ScanJobDto(
        id=model.id,
        storage_root_id=model.storage_root_id,
        job_type=model.job_type,
        mode=model.mode,
        status=model.status,
        started_at=model.started_at,
        finished_at=model.finished_at,
        stats=model.stats or {},
    )



def enqueue_scan_job(db: Session, payload: ScanRequest) -> ScanJob:
    requested_root_ids = payload.storage_root_ids
    storage_roots = resolve_scan_roots(db, requested_root_ids)

    scan_job = ScanJob(
        storage_root_id=requested_root_ids[0] if len(requested_root_ids) == 1 else None,
        mode=payload.mode,
        stats={"requestedStorageRoots": len(storage_roots)},
    )
    db.add(scan_job)
    db.commit()
    db.refresh(scan_job)
    return ingestion.run_basic_scan(db, scan_job, storage_roots)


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
) -> list[ScanJob]:
    stmt: Select[tuple[ScanJob]] = select(ScanJob).order_by(ScanJob.started_at.desc())
    if status is not None:
        stmt = stmt.where(ScanJob.status == status)
    if storage_root_id is not None:
        stmt = stmt.where(ScanJob.storage_root_id == storage_root_id)
    return list(db.scalars(stmt))



def get_scan_job(db: Session, job_id: UUID) -> ScanJob:
    stmt = select(ScanJob).where(ScanJob.id == job_id)
    job = db.scalar(stmt)
    if job is None:
        raise ScanJobNotFoundError()
    return job


def to_ingest_event_dto(model: IngestEvent) -> IngestEventDto:
    return IngestEventDto(
        id=model.id,
        content_file_id=model.content_file_id,
        event_type=model.event_type,
        status=model.status,
        payload_json=model.payload_json or {},
        created_at=model.created_at,
    )


def list_ingest_events(
    db: Session,
    *,
    content_file_id: UUID | None = None,
    status: str | None = None,
) -> list[IngestEvent]:
    stmt: Select[tuple[IngestEvent]] = select(IngestEvent).order_by(IngestEvent.created_at.desc())
    if content_file_id is not None:
        stmt = stmt.where(IngestEvent.content_file_id == content_file_id)
    if status is not None:
        stmt = stmt.where(IngestEvent.status == status)
    return list(db.scalars(stmt))
