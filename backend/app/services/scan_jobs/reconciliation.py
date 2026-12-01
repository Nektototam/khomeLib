"""Health and reconciliation helpers for scan jobs."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.scan_job import ScanJob
from app.schemas.admin import LifecycleControlAction
from app.services import scan_queue
from app.services.scan_jobs.dto import _get_requested_action
from app.services.scan_jobs.errors import (
    ACTIVE_SCAN_JOB_STATUSES,
    _annotate_scan_job_error,
    _coerce_utc_datetime,
    _increment_stat,
    _read_positive_int,
)
from app.services.scan_jobs.queries import _scan_targets_overlap, get_scan_job_target_root_ids

logger = logging.getLogger(__name__)

def _get_last_progress_timestamp(scan_job: ScanJob) -> int | None:
    if not isinstance(scan_job.stats, Mapping):
        return None
    return _read_positive_int(scan_job.stats.get("lastProgressAtTs"))

def _get_last_heartbeat_timestamp(scan_job: ScanJob) -> int | None:
    heartbeat_at = scan_job.heartbeat_at
    if not isinstance(heartbeat_at, datetime):
        return None
    return int(_coerce_utc_datetime(heartbeat_at).timestamp())

def _get_last_liveness_timestamp(scan_job: ScanJob) -> int | None:
    heartbeat_ts = _get_last_heartbeat_timestamp(scan_job)
    if heartbeat_ts is not None:
        return heartbeat_ts
    return _get_last_progress_timestamp(scan_job)

def _get_scan_job_age_seconds(scan_job: ScanJob, *, now: datetime) -> int:
    last_liveness_ts = _get_last_liveness_timestamp(scan_job)
    if last_liveness_ts is not None:
        return max(0, int(now.timestamp()) - last_liveness_ts)

    started_at = scan_job.started_at
    comparison_now = now.replace(tzinfo=None) if started_at.tzinfo is None else now
    return max(0, int((comparison_now - started_at).total_seconds()))

def _mark_scan_job_orphaned(
    scan_job: ScanJob,
    *,
    evaluation_time: datetime,
    age_seconds: int,
) -> None:
    orphaned_stats = _increment_stat(scan_job.stats or {}, "errors")
    orphaned_stats = _increment_stat(orphaned_stats, "queueOrphaned")
    orphaned_stats["queueOrphanAgeSeconds"] = age_seconds
    orphaned_stats = _annotate_scan_job_error(
        orphaned_stats,
        scan_job,
        reason="queueOrphaned",
        stage="admin-queue-reconcile",
        evaluation_time=evaluation_time,
        message="Queued scan job disappeared from Redis queue before worker pickup.",
    )
    scan_job.status = "error"
    scan_job.finished_at = evaluation_time
    scan_job.control_request_json = None
    scan_job.stats = orphaned_stats
    logger.warning(
        (
            "Marked queued scan job %s as orphaned after %s seconds "
            "(checkpoint=%s, stats=%s)"
        ),
        scan_job.id,
        age_seconds,
        scan_job.checkpoint_json,
        scan_job.stats,
    )

def _build_recovery_checkpoint(scan_job: ScanJob, *, evaluation_time: datetime) -> dict[str, Any]:
    raw_checkpoint = scan_job.checkpoint_json
    if isinstance(raw_checkpoint, Mapping):
        checkpoint = dict(raw_checkpoint)
    else:
        checkpoint = {
            "storage_root_index": 0,
            "processed_files": int((scan_job.stats or {}).get("filesDiscovered", 0)),
            "last_completed_relative_path": None,
            "last_completed_archive_member_path": None,
            "root_started": True,
            "fallback": True,
        }
    checkpoint["updated_at"] = evaluation_time.isoformat()
    return checkpoint

def _force_acknowledge_scan_job_control(
    scan_job: ScanJob,
    *,
    action: LifecycleControlAction,
    evaluation_time: datetime,
) -> None:
    forced_stats = dict(scan_job.stats or {})
    forced_stats["lastProgressAtTs"] = int(evaluation_time.timestamp())
    forced_stats = _increment_stat(forced_stats, "forcedControlRecovery")
    scan_job.heartbeat_at = evaluation_time

    if action == "cancel":
        forced_stats = _increment_stat(forced_stats, "cancelAcknowledged")
        forced_stats = _increment_stat(forced_stats, "forcedCancelAcknowledged")
        scan_job.status = "cancelled"
        scan_job.finished_at = evaluation_time
        scan_job.checkpoint_json = None
    else:
        forced_stats = _increment_stat(forced_stats, "pauseCount")
        forced_stats = _increment_stat(forced_stats, "forcedPauseAcknowledged")
        scan_job.status = "paused"
        scan_job.finished_at = None
        scan_job.checkpoint_json = _build_recovery_checkpoint(
            scan_job,
            evaluation_time=evaluation_time,
        )

    scan_job.control_request_json = None
    scan_job.stats = forced_stats

def _should_force_acknowledge_scan_job_control(
    scan_job: ScanJob,
    *,
    requested_at: datetime | None,
    now: datetime,
) -> bool:
    if scan_job.status != "running":
        return False

    settings = get_settings()
    last_liveness_ts = _get_last_liveness_timestamp(scan_job)
    requested_at_utc = _coerce_utc_datetime(requested_at) if requested_at is not None else None
    idle_age_seconds = _get_scan_job_age_seconds(scan_job, now=now)

    if requested_at_utc is not None:
        idle_reference_ts = int(requested_at_utc.timestamp())
        if last_liveness_ts is not None:
            idle_reference_ts = max(idle_reference_ts, last_liveness_ts)
        idle_age_seconds = max(0, int(now.timestamp()) - idle_reference_ts)

    return idle_age_seconds >= settings.scan_job_control_ack_grace_seconds

def reconcile_pending_scan_job_controls(
    db: Session,
    *,
    target_root_ids: set[UUID] | None = None,
    exclude_job_id: UUID | None = None,
) -> list[ScanJob]:
    stmt = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status == "running",
    )
    running_jobs = list(db.scalars(stmt))
    evaluation_time = datetime.now(UTC)
    updated_jobs: list[ScanJob] = []

    for scan_job in running_jobs:
        if exclude_job_id is not None and scan_job.id == exclude_job_id:
            continue
        if target_root_ids is not None and not _scan_targets_overlap(db, scan_job, target_root_ids):
            continue

        requested_action, requested_at = _get_requested_action(scan_job)
        if requested_action is None:
            continue
        if not _should_force_acknowledge_scan_job_control(
            scan_job,
            requested_at=requested_at,
            now=evaluation_time,
        ):
            continue

        _force_acknowledge_scan_job_control(
            scan_job,
            action=requested_action,
            evaluation_time=evaluation_time,
        )
        updated_jobs.append(scan_job)

    if updated_jobs:
        db.commit()
        for scan_job in updated_jobs:
            db.refresh(scan_job)

    return updated_jobs

def is_scan_job_stale(scan_job: ScanJob, *, now: datetime | None = None) -> bool:
    if scan_job.status != "running":
        return False

    settings = get_settings()
    evaluation_time = now or datetime.now(UTC)
    age_seconds = _get_scan_job_age_seconds(scan_job, now=evaluation_time)
    last_heartbeat_ts = _get_last_heartbeat_timestamp(scan_job)
    last_progress_ts = _get_last_progress_timestamp(scan_job)

    if last_heartbeat_ts is None and last_progress_ts is None:
        return age_seconds >= settings.scan_job_initial_progress_grace_seconds
    return age_seconds >= settings.scan_job_stale_after_seconds

def mark_scan_job_stale(
    db: Session,
    scan_job: ScanJob,
    *,
    now: datetime | None = None,
) -> bool:
    if not is_scan_job_stale(scan_job, now=now):
        return False

    evaluation_time = now or datetime.now(UTC)
    age_seconds = _get_scan_job_age_seconds(scan_job, now=evaluation_time)
    last_heartbeat_ts = _get_last_heartbeat_timestamp(scan_job)
    last_progress_ts = _get_last_progress_timestamp(scan_job)
    stale_stats = _increment_stat(scan_job.stats or {}, "errors")
    stale_stats = _increment_stat(stale_stats, "staleDetected")
    stale_stats["staleAgeSeconds"] = age_seconds
    reason = "staleBeforeFirstCheckpoint"
    message = (
        "Worker did not persist the first checkpoint within the initial grace window."
    )
    if last_heartbeat_ts is None and last_progress_ts is None:
        stale_stats["staleBeforeFirstCheckpoint"] = 1
    else:
        stale_stats["staleHeartbeatExpired"] = 1
        reason = "staleHeartbeatExpired"
        message = "Worker stopped refreshing scan job checkpoints within the stale window."

    stale_stats = _annotate_scan_job_error(
        stale_stats,
        scan_job,
        reason=reason,
        stage="admin-health-reconcile",
        evaluation_time=evaluation_time,
        message=message,
    )

    scan_job.status = "error"
    scan_job.finished_at = evaluation_time
    scan_job.heartbeat_at = evaluation_time
    scan_job.control_request_json = None
    scan_job.stats = stale_stats
    logger.warning(
        (
            "Marked running scan job %s as stale reason=%s age_seconds=%s "
            "checkpoint=%s stats=%s"
        ),
        scan_job.id,
        reason,
        age_seconds,
        scan_job.checkpoint_json,
        scan_job.stats,
    )
    db.flush()
    return True

def _mark_scan_job_duplicate_suppressed(
    scan_job: ScanJob,
    *,
    evaluation_time: datetime,
) -> None:
    duplicate_stats = _increment_stat(scan_job.stats or {}, "errors")
    duplicate_stats = _increment_stat(duplicate_stats, "duplicateSuppressed")
    duplicate_stats = _annotate_scan_job_error(
        duplicate_stats,
        scan_job,
        reason="duplicateSuppressed",
        stage="admin-duplicate-reconcile",
        evaluation_time=evaluation_time,
        message="Overlapping queued scan job was suppressed to avoid duplicate work.",
    )
    scan_job.status = "error"
    scan_job.finished_at = evaluation_time
    scan_job.control_request_json = None
    scan_job.stats = duplicate_stats
    logger.warning(
        "Suppressed overlapping queued scan job %s to avoid duplicate work (stats=%s)",
        scan_job.id,
        scan_job.stats,
    )

def reconcile_scan_job_health(
    db: Session,
    *,
    target_root_ids: set[UUID] | None = None,
    exclude_job_id: UUID | None = None,
) -> list[ScanJob]:
    stmt = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status == "running",
    )
    running_jobs = list(db.scalars(stmt))
    evaluation_time = datetime.now(UTC)
    updated_jobs: list[ScanJob] = []

    for scan_job in running_jobs:
        if exclude_job_id is not None and scan_job.id == exclude_job_id:
            continue
        if target_root_ids is not None and not _scan_targets_overlap(db, scan_job, target_root_ids):
            continue
        if mark_scan_job_stale(db, scan_job, now=evaluation_time):
            updated_jobs.append(scan_job)

    if updated_jobs:
        db.commit()
        for scan_job in updated_jobs:
            db.refresh(scan_job)

    return updated_jobs

def reconcile_queued_scan_job_duplicates(db: Session) -> list[ScanJob]:
    stmt = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status.in_(ACTIVE_SCAN_JOB_STATUSES),
    )
    active_jobs = list(db.scalars(stmt))
    status_priority = {"running": 0, "paused": 1, "queued": 2}
    claimed_targets: list[tuple[UUID, set[UUID]]] = []
    suppressed_jobs: list[ScanJob] = []
    evaluation_time = datetime.now(UTC)

    for scan_job in sorted(
        active_jobs,
        key=lambda job: (status_priority.get(job.status, 99), job.started_at, str(job.id)),
    ):
        target_root_ids = get_scan_job_target_root_ids(db, scan_job)
        if not target_root_ids:
            claimed_targets.append((scan_job.id, target_root_ids))
            continue

        overlaps_existing_claim = any(
            bool(existing_target_ids.intersection(target_root_ids))
            for _, existing_target_ids in claimed_targets
        )
        if scan_job.status == "queued" and overlaps_existing_claim:
            _mark_scan_job_duplicate_suppressed(
                scan_job,
                evaluation_time=evaluation_time,
            )
            suppressed_jobs.append(scan_job)
            continue

        claimed_targets.append((scan_job.id, target_root_ids))

    if suppressed_jobs:
        db.commit()
        for scan_job in suppressed_jobs:
            db.refresh(scan_job)

    return suppressed_jobs

def reconcile_orphaned_queued_scan_jobs(db: Session) -> list[ScanJob]:
    settings = get_settings()
    try:
        queued_job_ids = {payload.job_id for payload in scan_queue.list_queued_scan_jobs()}
    except scan_queue.ScanQueueUnavailableError:
        return []

    stmt = select(ScanJob).where(
        ScanJob.archived_at.is_(None),
        ScanJob.status == "queued",
    )
    queued_jobs = list(db.scalars(stmt))
    evaluation_time = datetime.now(UTC)
    updated_jobs: list[ScanJob] = []

    for scan_job in queued_jobs:
        if scan_job.id in queued_job_ids:
            continue
        age_seconds = _get_scan_job_age_seconds(scan_job, now=evaluation_time)
        if age_seconds < settings.scan_job_queue_orphan_grace_seconds:
            continue
        _mark_scan_job_orphaned(
            scan_job,
            evaluation_time=evaluation_time,
            age_seconds=age_seconds,
        )
        updated_jobs.append(scan_job)

    if updated_jobs:
        db.commit()
        for scan_job in updated_jobs:
            db.refresh(scan_job)

    return updated_jobs
