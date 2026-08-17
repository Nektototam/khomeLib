"""Compatibility coordinator for scan-job and admin helper operations.

Scan-job lifecycle, queries, and reconciliation live in `app.services.scan_jobs`.
This module re-exports the previous public surface so existing imports keep working.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.schemas.admin import EmbeddingBackfillResponse
from app.services.scan_jobs.dto import to_dto, to_ingest_event_dto
from app.services.scan_jobs.errors import (
    ScanJobConflictError,
    ScanJobNotFoundError,
    ScanJobTargetNotFoundError,
    ScanQueueUnavailableError,
)
from app.services.scan_jobs.lifecycle import (
    archive_scan_job,
    archive_terminal_scan_jobs,
    enqueue_scan_job,
    ensure_no_overlapping_active_scan_jobs,
    request_cancel_scan_job,
    request_pause_scan_job,
    resume_scan_job,
    suppress_overlapping_queued_scan_jobs,
)
from app.services.scan_jobs.queries import (
    build_scan_request_for_job,
    get_scan_job,
    get_scan_job_target_root_ids,
    list_ingest_events,
    list_scan_jobs,
    resolve_scan_roots,
)
from app.services.scan_jobs.reconciliation import (
    is_scan_job_stale,
    mark_scan_job_stale,
    reconcile_orphaned_queued_scan_jobs,
    reconcile_pending_scan_job_controls,
    reconcile_queued_scan_job_duplicates,
    reconcile_scan_job_health,
)

__all__ = [
    "ScanJobConflictError",
    "ScanJobNotFoundError",
    "ScanJobTargetNotFoundError",
    "ScanQueueUnavailableError",
    "archive_scan_job",
    "archive_terminal_scan_jobs",
    "build_scan_request_for_job",
    "enqueue_pending_embeddings",
    "enqueue_scan_job",
    "ensure_no_overlapping_active_scan_jobs",
    "get_scan_job",
    "get_scan_job_target_root_ids",
    "is_scan_job_stale",
    "list_ingest_events",
    "list_scan_jobs",
    "mark_scan_job_stale",
    "reconcile_orphaned_queued_scan_jobs",
    "reconcile_pending_scan_job_controls",
    "reconcile_queued_scan_job_duplicates",
    "reconcile_scan_job_health",
    "request_cancel_scan_job",
    "request_pause_scan_job",
    "resolve_scan_roots",
    "resume_scan_job",
    "suppress_overlapping_queued_scan_jobs",
    "to_dto",
    "to_ingest_event_dto",
]


def enqueue_pending_embeddings(db: Session, limit: int) -> EmbeddingBackfillResponse:
    return EmbeddingBackfillResponse(status="disabled", item_count=0)
