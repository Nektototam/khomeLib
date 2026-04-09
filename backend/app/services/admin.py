from __future__ import annotations

import logging
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import (
    EmbeddingBackfillResponse,
    IngestEventDto,
    LifecycleControlAction,
    ScanJobDto,
    ScanQueuePayload,
    ScanRequest,
)
from app.services import scan_queue

logger = logging.getLogger(__name__)


class ScanJobTargetNotFoundError(Exception):
    """Raised when one or more requested storage roots do not exist."""


class ScanJobNotFoundError(Exception):
    """Raised when a requested scan job does not exist."""


class ScanJobConflictError(Exception):
    """Raised when a scan job lifecycle transition is not allowed."""

    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


class ScanQueueUnavailableError(Exception):
    """Raised when a scan job cannot be enqueued for background execution."""


TERMINAL_SCAN_JOB_STATUSES = {"completed", "error", "cancelled"}
ACTIVE_SCAN_JOB_STATUSES = {"queued", "running", "paused"}
LIFECYCLE_ACTIONS = {"pause", "cancel"}


def _get_requested_action(model: ScanJob) -> tuple[LifecycleControlAction | None, datetime | None]:
    raw_control_request = model.control_request_json
    if not isinstance(raw_control_request, Mapping):
        return None, None

    raw_action = raw_control_request.get("action")
    action: LifecycleControlAction | None = (
        raw_action if raw_action in LIFECYCLE_ACTIONS else None
    )
    raw_requested_at = raw_control_request.get("requested_at")
    if not isinstance(raw_requested_at, str):
        return action, None

    try:
        return action, datetime.fromisoformat(raw_requested_at)
    except ValueError:
        return action, None


def _build_control_request(action: LifecycleControlAction) -> dict[str, str]:
    return {
        "action": action,
        "requested_at": datetime.now(UTC).isoformat(),
    }


def _increment_stat(stats: dict[str, Any], key: str) -> dict[str, Any]:
    updated_stats = dict(stats)
    updated_stats[key] = int(updated_stats.get(key, 0)) + 1
    return updated_stats


def _truncate_error_message(value: str | None, *, limit: int = 500) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    return normalized[:limit]


def _write_checkpoint_fields_to_stats(
    stats: dict[str, Any],
    checkpoint: Mapping[str, Any] | None,
) -> None:
    if checkpoint is None:
        return

    storage_root_index = checkpoint.get("storage_root_index")
    if isinstance(storage_root_index, int) and storage_root_index >= 0:
        stats["lastStorageRootIndex"] = storage_root_index

    relative_path = checkpoint.get("last_completed_relative_path")
    if isinstance(relative_path, str) and relative_path.strip():
        stats["lastCompletedRelativePath"] = relative_path

    archive_member_path = checkpoint.get("last_completed_archive_member_path")
    if isinstance(archive_member_path, str) and archive_member_path.strip():
        stats["lastCompletedArchiveMemberPath"] = archive_member_path


def _annotate_scan_job_error(
    stats: dict[str, Any],
    scan_job: ScanJob,
    *,
    reason: str,
    stage: str,
    evaluation_time: datetime,
    message: str | None = None,
) -> dict[str, Any]:
    error_stats = dict(stats)
    error_stats["errorReason"] = reason
    error_stats["errorStage"] = stage
    error_stats["errorOccurredAt"] = evaluation_time.isoformat()
    truncated_message = _truncate_error_message(message)
    if truncated_message is not None:
        error_stats["errorMessage"] = truncated_message
    checkpoint = scan_job.checkpoint_json
    _write_checkpoint_fields_to_stats(
        error_stats,
        checkpoint if isinstance(checkpoint, Mapping) else None,
    )
    return error_stats


def _read_positive_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, float):
        coerced = int(value)
        return coerced if coerced >= 0 else None
    if isinstance(value, str):
        stripped = value.strip()
        if stripped.isdigit():
            return int(stripped)
    return None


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


def _coerce_utc_datetime(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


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
        db.commit()
        db.refresh(primary_job)
        for queued_job in suppressed_jobs:
            db.refresh(queued_job)

    return suppressed_jobs



def to_dto(model: ScanJob) -> ScanJobDto:
    requested_action, requested_action_at = _get_requested_action(model)
    return ScanJobDto(
        id=model.id,
        storage_root_id=model.storage_root_id,
        job_type=model.job_type,
        mode=model.mode,
        status=model.status,
        started_at=model.started_at,
        heartbeat_at=model.heartbeat_at,
        finished_at=model.finished_at,
        stats=model.stats or {},
        requested_action=requested_action,
        requested_action_at=requested_action_at,
    )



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
    db.commit()
    db.refresh(scan_job)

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
        db.commit()
        db.refresh(scan_job)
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


def enqueue_pending_embeddings(db: Session, limit: int) -> EmbeddingBackfillResponse:
    return EmbeddingBackfillResponse(status="disabled", item_count=0)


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
    reconcile_pending_scan_job_controls(db)
    reconcile_scan_job_health(db)
    reconcile_queued_scan_job_duplicates(db)
    reconcile_orphaned_queued_scan_jobs(db)
    stmt = select(ScanJob).where(ScanJob.id == job_id, ScanJob.archived_at.is_(None))
    job = db.scalar(stmt)
    if job is None:
        raise ScanJobNotFoundError()
    if mark_scan_job_stale(db, job):
        db.commit()
        db.refresh(job)
    return job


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
            db.commit()
            db.refresh(scan_job)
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
        db.commit()
        db.refresh(scan_job)
        logger.info("Force-acknowledged pause for stale running scan job %s", scan_job.id)
        return scan_job

    scan_job.control_request_json = _build_control_request("pause")
    db.commit()
    db.refresh(scan_job)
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
            db.commit()
            db.refresh(scan_job)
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
        db.commit()
        db.refresh(scan_job)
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
        db.commit()
        db.refresh(scan_job)
        logger.info("Force-acknowledged cancel for stale running scan job %s", scan_job.id)
        return scan_job

    scan_job.control_request_json = _build_control_request("cancel")
    db.commit()
    db.refresh(scan_job)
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

    try:
        scan_queue.enqueue_scan_job(queue_payload)
    except scan_queue.ScanQueueUnavailableError as exc:
        raise ScanQueueUnavailableError() from exc

    scan_job.status = "queued"
    scan_job.heartbeat_at = None
    scan_job.finished_at = None
    scan_job.control_request_json = None
    scan_job.stats = _increment_stat(scan_job.stats or {}, "resumeCount")
    db.commit()
    db.refresh(scan_job)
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
