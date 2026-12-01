"""Lifecycle orchestration for scan jobs: enqueue, pause, cancel, resume, archive."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.core.logging import job_log_context
from app.core.transactions import commit_and_refresh
from app.models.scan_job import ScanJob
from app.schemas.admin import LifecycleControlAction, ScanQueuePayload, ScanRequest
from app.services import scan_queue
from app.services.scan_jobs.dto import _get_requested_action
from app.services.scan_jobs.errors import (
    TERMINAL_SCAN_JOB_STATUSES,
    ScanJobConflictError,
    ScanQueueUnavailableError,
    _annotate_scan_job_error,
    _increment_stat,
)
from app.services.scan_jobs.queries import (
    _scan_targets_overlap,
    build_scan_request_for_job,
    find_overlapping_active_scan_jobs,
    get_scan_job,
    get_scan_job_target_root_ids,
    resolve_scan_roots,
)
from app.services.scan_jobs.reconciliation import (
    _force_acknowledge_scan_job_control,
    _mark_scan_job_duplicate_suppressed,
    _should_force_acknowledge_scan_job_control,
    reconcile_pending_scan_job_controls,
    reconcile_scan_job_health,
)

logger = logging.getLogger(__name__)

def _build_control_request(action: LifecycleControlAction) -> dict[str, str]:
    return {
        "action": action,
        "requested_at": datetime.now(UTC).isoformat(),
    }

def ensure_no_overlapping_active_scan_jobs(
    db: Session,
    *,
    target_root_ids: set[UUID],
    exclude_job_id: UUID | None = None,
) -> None:
    reconcile_pending_scan_job_controls(
        db,
        target_root_ids=target_root_ids,
        exclude_job_id=exclude_job_id,
    )
    reconcile_scan_job_health(
        db,
        target_root_ids=target_root_ids,
        exclude_job_id=exclude_job_id,
    )
    conflicting_jobs = find_overlapping_active_scan_jobs(
        db,
        target_root_ids=target_root_ids,
        exclude_job_id=exclude_job_id,
    )
    if not conflicting_jobs:
        return

    conflicting_jobs.sort(
        key=lambda job: (
            job.status != "running",
            job.started_at,
        )
    )
    conflicting_job = conflicting_jobs[0]
    overlapping_roots = len(
        get_scan_job_target_root_ids(db, conflicting_job).intersection(target_root_ids)
    )
    raise ScanJobConflictError(
        "An active scan job already covers this target "
        f"(job {conflicting_job.id}, status {conflicting_job.status}, "
        f"overlapping roots {overlapping_roots}). "
        "Cancel, pause, or wait for the existing job before starting another scan."
    )

def suppress_overlapping_queued_scan_jobs(
    db: Session,
    *,
    primary_job: ScanJob,
    target_root_ids: set[UUID],
) -> list[ScanJob]:
    if not target_root_ids:
        return []

    stmt = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status == "queued",
        ScanJob.id != primary_job.id,
    )
    queued_jobs = list(db.scalars(stmt))
    suppressed_jobs: list[ScanJob] = []
    evaluation_time = datetime.now(UTC)

    for queued_job in queued_jobs:
        if not _scan_targets_overlap(db, queued_job, target_root_ids):
            continue
        _mark_scan_job_duplicate_suppressed(
            queued_job,
            evaluation_time=evaluation_time,
        )
        suppressed_jobs.append(queued_job)

    if suppressed_jobs:
        commit_and_refresh(db, primary_job)
        for queued_job in suppressed_jobs:
            db.refresh(queued_job)

    return suppressed_jobs

def enqueue_scan_job(db: Session, payload: ScanRequest) -> ScanJob:
    requested_root_ids = payload.storage_root_ids
    storage_roots = resolve_scan_roots(db, requested_root_ids)
    target_root_ids = {storage_root.id for storage_root in storage_roots}
    ensure_no_overlapping_active_scan_jobs(db, target_root_ids=target_root_ids)

    initial_stats = {"requestedStorageRoots": len(storage_roots)}
    if payload.max_files is not None:
        initial_stats["maxFiles"] = payload.max_files
    if payload.max_archive_members_per_archive is not None:
        initial_stats["maxArchiveMembersPerArchive"] = payload.max_archive_members_per_archive

    scan_job = ScanJob(
        storage_root_id=requested_root_ids[0] if len(requested_root_ids) == 1 else None,
        mode=payload.mode,
        status="queued",
        heartbeat_at=None,
        stats=initial_stats,
        request_payload_json=payload.model_dump(mode="json"),
    )
    db.add(scan_job)
    commit_and_refresh(db, scan_job)

    with job_log_context(scan_job.id):
        queue_payload = ScanQueuePayload(
            job_id=scan_job.id,
            storage_root_ids=[storage_root.id for storage_root in storage_roots],
            mode=payload.mode,
            max_files=payload.max_files,
            max_archive_members_per_archive=payload.max_archive_members_per_archive,
        )

        try:
            scan_queue.enqueue_scan_job(queue_payload)
        except scan_queue.ScanQueueUnavailableError as exc:
            errored_stats = dict(scan_job.stats or {})
            errored_stats["queueUnavailable"] = 1
            evaluation_time = datetime.now(UTC)
            errored_stats = _annotate_scan_job_error(
                errored_stats,
                scan_job,
                reason="queueUnavailable",
                stage="admin-enqueue",
                evaluation_time=evaluation_time,
                message="Redis queue unavailable while enqueueing scan job.",
            )
            scan_job.status = "error"
            scan_job.finished_at = evaluation_time
            scan_job.stats = errored_stats
            commit_and_refresh(db, scan_job)
            logger.exception(
                "Failed to enqueue scan job %s because Redis queue is unavailable",
                scan_job.id,
            )
            raise ScanQueueUnavailableError() from exc

        logger.info(
            "Enqueued scan job %s (mode=%s, roots=%s)",
            scan_job.id,
            payload.mode,
            len(storage_roots),
        )

    return scan_job

def request_pause_scan_job(db: Session, job_id: UUID) -> ScanJob:
    scan_job = get_scan_job(db, job_id)
    evaluation_time = datetime.now(UTC)
    requested_action, requested_at = _get_requested_action(scan_job)
    if requested_action is not None:
        if requested_action == "pause" and _should_force_acknowledge_scan_job_control(
            scan_job,
            requested_at=requested_at,
            now=evaluation_time,
        ):
            _force_acknowledge_scan_job_control(
                scan_job,
                action="pause",
                evaluation_time=evaluation_time,
            )
            commit_and_refresh(db, scan_job)
            return scan_job
        raise ScanJobConflictError(
            "A lifecycle control request is already pending for this scan job."
        )
    if scan_job.status != "running":
        raise ScanJobConflictError("Only running scan jobs can be paused.")

    if _should_force_acknowledge_scan_job_control(
        scan_job,
        requested_at=None,
        now=evaluation_time,
    ):
        _force_acknowledge_scan_job_control(
            scan_job,
            action="pause",
            evaluation_time=evaluation_time,
        )
        commit_and_refresh(db, scan_job)
        logger.info("Force-acknowledged pause for stale running scan job %s", scan_job.id)
        return scan_job

    scan_job.control_request_json = _build_control_request("pause")
    commit_and_refresh(db, scan_job)
    logger.info("Accepted pause request for scan job %s", scan_job.id)
    return scan_job

def request_cancel_scan_job(db: Session, job_id: UUID) -> ScanJob:
    scan_job = get_scan_job(db, job_id)
    evaluation_time = datetime.now(UTC)
    requested_action, requested_at = _get_requested_action(scan_job)
    if requested_action is not None:
        if requested_action == "cancel" and _should_force_acknowledge_scan_job_control(
            scan_job,
            requested_at=requested_at,
            now=evaluation_time,
        ):
            _force_acknowledge_scan_job_control(
                scan_job,
                action="cancel",
                evaluation_time=evaluation_time,
            )
            commit_and_refresh(db, scan_job)
            return scan_job
        raise ScanJobConflictError(
            "A lifecycle control request is already pending for this scan job."
        )
    if scan_job.status == "queued":
        scan_job.status = "cancelled"
        scan_job.finished_at = datetime.now(UTC)
        scan_job.checkpoint_json = None
        scan_job.control_request_json = None
        scan_job.stats = _increment_stat(scan_job.stats or {}, "cancelAcknowledged")
        commit_and_refresh(db, scan_job)
        logger.info("Cancelled queued scan job %s before worker pickup", scan_job.id)
        return scan_job
    if scan_job.status != "running":
        raise ScanJobConflictError("Only queued or running scan jobs can be cancelled.")

    if _should_force_acknowledge_scan_job_control(
        scan_job,
        requested_at=None,
        now=evaluation_time,
    ):
        _force_acknowledge_scan_job_control(
            scan_job,
            action="cancel",
            evaluation_time=evaluation_time,
        )
        commit_and_refresh(db, scan_job)
        logger.info("Force-acknowledged cancel for stale running scan job %s", scan_job.id)
        return scan_job

    scan_job.control_request_json = _build_control_request("cancel")
    commit_and_refresh(db, scan_job)
    logger.info("Accepted cancel request for scan job %s", scan_job.id)
    return scan_job

def resume_scan_job(db: Session, job_id: UUID) -> ScanJob:
    scan_job = get_scan_job(db, job_id)
    requested_action, _ = _get_requested_action(scan_job)
    if requested_action is not None:
        raise ScanJobConflictError(
            "A lifecycle control request is already pending for this scan job."
        )
    if scan_job.status != "paused":
        raise ScanJobConflictError("Only paused scan jobs can be resumed.")

    request_payload = build_scan_request_for_job(scan_job)
    storage_roots = resolve_scan_roots(db, request_payload.storage_root_ids)
    target_root_ids = {storage_root.id for storage_root in storage_roots}
    ensure_no_overlapping_active_scan_jobs(
        db,
        target_root_ids=target_root_ids,
        exclude_job_id=scan_job.id,
    )
    queue_payload = ScanQueuePayload(
        job_id=scan_job.id,
        storage_root_ids=[storage_root.id for storage_root in storage_roots],
        mode=request_payload.mode,
        max_files=request_payload.max_files,
        max_archive_members_per_archive=request_payload.max_archive_members_per_archive,
    )

    prev_status = scan_job.status
    prev_heartbeat_at = scan_job.heartbeat_at
    prev_finished_at = scan_job.finished_at
    prev_control_request_json = scan_job.control_request_json
    prev_stats = dict(scan_job.stats or {})

    scan_job.status = "queued"
    scan_job.heartbeat_at = None
    scan_job.finished_at = None
    scan_job.control_request_json = None
    scan_job.stats = _increment_stat(prev_stats, "resumeCount")
    commit_and_refresh(db, scan_job)

    try:
        scan_queue.enqueue_scan_job(queue_payload)
    except scan_queue.ScanQueueUnavailableError as exc:
        scan_job.status = prev_status
        scan_job.heartbeat_at = prev_heartbeat_at
        scan_job.finished_at = prev_finished_at
        scan_job.control_request_json = prev_control_request_json
        scan_job.stats = prev_stats
        commit_and_refresh(db, scan_job)
        raise ScanQueueUnavailableError() from exc

    logger.info("Re-queued paused scan job %s for resume", scan_job.id)
    return scan_job

def archive_scan_job(db: Session, job_id: UUID) -> None:
    scan_job = get_scan_job(db, job_id)
    if scan_job.status not in TERMINAL_SCAN_JOB_STATUSES:
        raise ScanJobConflictError(
            "Only completed, cancelled, or errored scan jobs can be deleted from history."
        )

    scan_job.archived_at = datetime.now(UTC)
    db.commit()
    logger.info("Archived terminal scan job %s from standard history", scan_job.id)

def archive_terminal_scan_jobs(
    db: Session,
    *,
    statuses: list[str] | None = None,
    storage_root_id: UUID | None = None,
) -> int:
    requested_statuses = set(statuses or [])
    if requested_statuses:
        non_terminal_statuses = requested_statuses.difference(TERMINAL_SCAN_JOB_STATUSES)
        if non_terminal_statuses:
            raise ScanJobConflictError(
                "Bulk cleanup only supports completed, cancelled, or errored scan jobs."
            )
        target_statuses = requested_statuses
    else:
        target_statuses = TERMINAL_SCAN_JOB_STATUSES

    stmt: Select[tuple[ScanJob]] = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status.in_(target_statuses),
    )
    if storage_root_id is not None:
        stmt = stmt.where(ScanJob.storage_root_id == storage_root_id)

    jobs_to_archive = list(db.scalars(stmt))
    if not jobs_to_archive:
        return 0

    archived_at = datetime.now(UTC)
    for scan_job in jobs_to_archive:
        scan_job.archived_at = archived_at

    db.commit()
    logger.info(
        "Archived %s terminal scan job(s) from standard history",
        len(jobs_to_archive),
    )
    return len(jobs_to_archive)
