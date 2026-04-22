"""Scan-job progress persistence and heartbeat helpers."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.db import SessionLocal, set_session_statement_timeout
from app.models.scan_job import ScanJob

logger = logging.getLogger(__name__)


def normalize_utc_datetime(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def update_checkpoint_stats(
    stats: dict[str, Any],
    checkpoint: dict[str, Any] | None,
) -> None:
    if not isinstance(checkpoint, dict):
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


def maybe_log_scan_progress(
    scan_job: ScanJob,
    storage_root: Any,
    stats: dict[str, Any],
    checkpoint: dict[str, Any] | None,
    progress_log_state: dict[str, Any],
    *,
    log_every_files: int = 250,
    log_min_seconds: int = 30,
) -> None:
    files_discovered = int(stats.get("filesDiscovered", 0))
    if files_discovered <= 0:
        return

    now = datetime.now(UTC)
    last_logged_files = int(progress_log_state.get("last_logged_files", 0))
    last_logged_at = progress_log_state.get("last_logged_at")
    if not isinstance(last_logged_at, datetime):
        last_logged_at = now

    enough_files = files_discovered - last_logged_files >= log_every_files
    enough_time = (now - last_logged_at).total_seconds() >= log_min_seconds
    if not enough_files and not enough_time:
        return

    logger.info(
        (
            "Scan progress job=%s root=%s (%s) files=%s created=%s updated=%s "
            "skipped=%s texts=%s last_path=%s archive_member=%s"
        ),
        scan_job.id,
        storage_root.id,
        storage_root.name,
        files_discovered,
        int(stats.get("contentFilesCreated", 0)),
        int(stats.get("contentFilesUpdated", 0)),
        int(stats.get("contentFilesSkipped", 0)),
        int(stats.get("textsExtracted", 0)),
        (
            checkpoint.get("last_completed_relative_path")
            if isinstance(checkpoint, dict)
            else None
        ),
        (
            checkpoint.get("last_completed_archive_member_path")
            if isinstance(checkpoint, dict)
            else None
        ),
    )
    progress_log_state["last_logged_files"] = files_discovered
    progress_log_state["last_logged_at"] = now


def initialize_progress_persist_state(stats: dict[str, Any]) -> dict[str, Any]:
    now = datetime.now(UTC)
    return {
        "last_persisted_files": int(stats.get("filesDiscovered", 0)),
        "last_persisted_at": now,
    }


def initialize_scan_job_heartbeat_state(scan_job: ScanJob) -> dict[str, Any]:
    heartbeat_at = scan_job.heartbeat_at
    now = datetime.now(UTC)
    if isinstance(heartbeat_at, datetime):
        now = normalize_utc_datetime(heartbeat_at)
    return {"last_heartbeat_at": now}


def mark_scan_job_heartbeat_persisted(
    heartbeat_state: dict[str, Any],
    heartbeat_at: datetime,
) -> None:
    heartbeat_state["last_heartbeat_at"] = normalize_utc_datetime(heartbeat_at)


def should_persist_scan_job_heartbeat(
    heartbeat_state: dict[str, Any],
    *,
    min_seconds: int = 15,
) -> bool:
    last_heartbeat_at = heartbeat_state.get("last_heartbeat_at")
    if not isinstance(last_heartbeat_at, datetime):
        return True
    last_heartbeat_at = normalize_utc_datetime(last_heartbeat_at)
    return (datetime.now(UTC) - last_heartbeat_at).total_seconds() >= min_seconds


def persist_scan_job_heartbeat(
    scan_job_id: Any,
    *,
    heartbeat_at: datetime | None = None,
) -> datetime:
    heartbeat_time = heartbeat_at or datetime.now(UTC)
    heartbeat_db = SessionLocal()
    try:
        heartbeat_db.execute(
            update(ScanJob)
            .where(
                ScanJob.id == scan_job_id,
                ScanJob.status == "running",
            )
            .values(heartbeat_at=heartbeat_time)
        )
        heartbeat_db.commit()
    finally:
        heartbeat_db.close()
    return heartbeat_time


def maybe_persist_scan_job_heartbeat(
    scan_job: ScanJob,
    heartbeat_state: dict[str, Any],
    *,
    force: bool = False,
    min_seconds: int = 15,
) -> bool:
    if not force and not should_persist_scan_job_heartbeat(
        heartbeat_state,
        min_seconds=min_seconds,
    ):
        return False

    heartbeat_at = persist_scan_job_heartbeat(scan_job.id)
    scan_job.heartbeat_at = heartbeat_at
    mark_scan_job_heartbeat_persisted(heartbeat_state, heartbeat_at)
    return True


def mark_progress_persisted(
    progress_persist_state: dict[str, Any],
    stats: dict[str, Any],
) -> None:
    progress_persist_state["last_persisted_files"] = int(stats.get("filesDiscovered", 0))
    progress_persist_state["last_persisted_at"] = datetime.now(UTC)


def should_persist_scan_job_progress(
    stats: dict[str, Any],
    progress_persist_state: dict[str, Any],
    *,
    every_files: int = 250,
    min_seconds: int = 90,
) -> bool:
    files_discovered = int(stats.get("filesDiscovered", 0))
    last_persisted_files = int(progress_persist_state.get("last_persisted_files", 0))
    last_persisted_at = progress_persist_state.get("last_persisted_at")
    if not isinstance(last_persisted_at, datetime):
        last_persisted_at = datetime.now(UTC)

    enough_files = files_discovered - last_persisted_files >= every_files
    enough_time = (datetime.now(UTC) - last_persisted_at).total_seconds() >= min_seconds
    return enough_files or enough_time


def maybe_persist_scan_job_progress(
    db: Session,
    scan_job: ScanJob,
    stats: dict[str, Any],
    progress_persist_state: dict[str, Any],
    *,
    status: str | None = None,
    checkpoint: dict[str, Any] | None = None,
    force: bool = False,
    every_files: int = 250,
    min_seconds: int = 90,
) -> bool:
    if not force and status is None and not should_persist_scan_job_progress(
        stats,
        progress_persist_state,
        every_files=every_files,
        min_seconds=min_seconds,
    ):
        return False

    persist_scan_job_progress(
        db,
        scan_job,
        stats,
        status=status,
        checkpoint=checkpoint,
    )
    mark_progress_persisted(progress_persist_state, stats)
    return True


def initialize_scan_stats(
    scan_job: ScanJob,
    *,
    payload: Any | None,
    requested_roots: int,
) -> dict[str, Any]:
    stats = {
        "rootsScanned": 0,
        "archivesScanned": 0,
        "filesDiscovered": 0,
        "contentItemsCreated": 0,
        "contentFilesCreated": 0,
        "contentFilesUpdated": 0,
        "contentFilesSkipped": 0,
        "contentFilesMarkedMissing": 0,
        "contentItemsMarkedDeleted": 0,
        "contentItemsRestored": 0,
        "ingestEventsCreated": 0,
        "metadataExtracted": 0,
        "textsExtracted": 0,
        "missingRoots": 0,
        "scanLimitReached": 0,
    }
    stats.update(scan_job.stats or {})
    stats["requestedStorageRoots"] = requested_roots
    if payload is not None and payload.max_files is not None:
        stats["maxFiles"] = payload.max_files
    if payload is not None and payload.max_archive_members_per_archive is not None:
        stats["maxArchiveMembersPerArchive"] = payload.max_archive_members_per_archive
    return stats


def persist_scan_job_progress(
    db: Session,
    scan_job: ScanJob,
    stats: dict[str, Any],
    *,
    status: str | None = None,
    checkpoint: dict[str, Any] | None = None,
    statement_timeout_ms: int | None = None,
) -> None:
    from app.core.config import get_settings

    progress_time = datetime.now(UTC)
    if status is not None:
        scan_job.status = status
    stats["lastProgressAtTs"] = int(progress_time.timestamp())
    update_checkpoint_stats(stats, checkpoint)
    scan_job.stats = dict(stats)
    scan_job.heartbeat_at = progress_time
    if checkpoint is not None:
        scan_job.checkpoint_json = dict(checkpoint)
    db.commit()
    db.refresh(scan_job)
    timeout = statement_timeout_ms
    if timeout is None:
        timeout = get_settings().scan_database_statement_timeout_ms
    set_session_statement_timeout(db, timeout)
