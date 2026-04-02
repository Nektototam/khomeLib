from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models.scan_job import ScanJob
from app.schemas.admin import ScanQueuePayload, ScanRequest
from app.services import admin as admin_service
from app.services import embedding_worker, ingestion, scan_queue


class ScanWorkerJobNotFoundError(Exception):
    """Raised when a queued scan job is missing from the database."""


def process_scan_payload(db: Session, payload: ScanQueuePayload) -> ScanJob:
    scan_job = db.get(ScanJob, payload.job_id)
    if scan_job is None:
        raise ScanWorkerJobNotFoundError()
    if scan_job.status == "completed":
        return scan_job

    # Record the moment the worker actually begins processing this job.
    # started_at defaults to job creation time; we override it here so that
    # the field accurately reflects when work started, not when it was queued.
    scan_job.started_at = datetime.now(UTC)
    db.commit()

    request = ScanRequest(
        storage_root_ids=payload.storage_root_ids,
        mode=payload.mode,
        max_files=payload.max_files,
        max_archive_members_per_archive=payload.max_archive_members_per_archive,
    )
    storage_roots = admin_service.resolve_scan_roots(db, request.storage_root_ids)

    try:
        return ingestion.run_basic_scan(db, scan_job, storage_roots, payload=request)
    except Exception:
        db.rollback()
        mark_scan_job_error(db, payload.job_id)
        raise


def mark_scan_job_error(db: Session, job_id) -> None:
    scan_job = db.get(ScanJob, job_id)
    if scan_job is None:
        return
    errored_stats = dict(scan_job.stats or {})
    errored_stats["errors"] = int(errored_stats.get("errors", 0)) + 1
    scan_job.status = "error"
    scan_job.finished_at = datetime.now(UTC)
    scan_job.stats = errored_stats
    db.commit()
    db.refresh(scan_job)


def process_next_scan_job(*, block: bool = True, timeout: int | None = None) -> ScanJob | None:
    payload = scan_queue.dequeue_scan_job(block=block, timeout=timeout)
    if payload is None:
        return None

    db = SessionLocal()
    try:
        return process_scan_payload(db, payload)
    finally:
        db.close()


def run_worker_loop(
    *,
    once: bool = False,
    max_jobs: int | None = None,
    poll_timeout: int | None = None,
    exit_on_idle: bool = False,
) -> int:
    processed_jobs = 0

    while True:
        try:
            job = process_next_scan_job(block=False, timeout=poll_timeout)
        except ScanWorkerJobNotFoundError:
            processed_jobs += 1
            if once or (max_jobs is not None and processed_jobs >= max_jobs):
                return processed_jobs
            continue
        except Exception:
            processed_jobs += 1
            if once or (max_jobs is not None and processed_jobs >= max_jobs):
                raise
            continue

        if job is None:
            embedding_result = embedding_worker.process_next_embedding_job(
                block=not once,
                timeout=poll_timeout,
            )
            if embedding_result is None:
                if once or exit_on_idle:
                    return processed_jobs
                continue
            processed_jobs += 1
            if once or (max_jobs is not None and processed_jobs >= max_jobs):
                return processed_jobs
            continue

        processed_jobs += 1
        if once or (max_jobs is not None and processed_jobs >= max_jobs):
            return processed_jobs
