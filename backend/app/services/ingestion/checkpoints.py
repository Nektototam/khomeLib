"""Checkpoint serialization and resume-selection helpers."""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.scan_job import ScanJob
from app.services.ingestion._models import DiscoveredFile

logger = logging.getLogger(__name__)

LIFECYCLE_ACTIONS = {"pause", "cancel"}


def normalize_scan_checkpoint(raw_checkpoint: Any) -> dict[str, Any] | None:
    if not isinstance(raw_checkpoint, dict):
        return None

    storage_root_index = raw_checkpoint.get("storage_root_index")
    if not isinstance(storage_root_index, int) or storage_root_index < 0:
        return None

    processed_files = raw_checkpoint.get("processed_files")
    return {
        "storage_root_index": storage_root_index,
        "processed_files": processed_files if isinstance(processed_files, int) else 0,
        "last_completed_relative_path": (
            raw_checkpoint.get("last_completed_relative_path")
            if isinstance(raw_checkpoint.get("last_completed_relative_path"), str)
            else None
        ),
        "last_completed_archive_member_path": (
            raw_checkpoint.get("last_completed_archive_member_path")
            if isinstance(raw_checkpoint.get("last_completed_archive_member_path"), str)
            else None
        ),
        "root_started": bool(raw_checkpoint.get("root_started", False)),
    }


def build_scan_checkpoint(
    *,
    storage_root_index: int,
    processed_files: int,
    root_started: bool,
    relative_path: str | None = None,
    archive_member_path: str | None = None,
) -> dict[str, Any]:
    return {
        "storage_root_index": storage_root_index,
        "processed_files": processed_files,
        "last_completed_relative_path": relative_path,
        "last_completed_archive_member_path": archive_member_path,
        "root_started": root_started,
        "updated_at": datetime.now(UTC).isoformat(),
    }


def get_requested_scan_job_action(scan_job: ScanJob) -> str | None:
    raw_control_request = scan_job.control_request_json
    if not isinstance(raw_control_request, dict):
        return None
    action = raw_control_request.get("action")
    if action in LIFECYCLE_ACTIONS:
        return action
    return None


def maybe_apply_scan_job_control(
    db: Session,
    scan_job: ScanJob,
    stats: dict[str, Any],
    checkpoint: dict[str, Any],
    *,
    control_check_state: dict[str, float] | None = None,
    min_interval_seconds: float = 1.0,
    force: bool = True,
) -> ScanJob | None:
    if not force and control_check_state is not None:
        now_monotonic = time.monotonic()
        last_checked = control_check_state.get("last_monotonic", 0.0)
        if now_monotonic - last_checked < min_interval_seconds:
            return None
        control_check_state["last_monotonic"] = now_monotonic

    raw_control_request = db.scalar(
        select(ScanJob.control_request_json).where(ScanJob.id == scan_job.id)
    )
    scan_job.control_request_json = raw_control_request
    requested_action = get_requested_scan_job_action(scan_job)
    if requested_action is None:
        return None

    if requested_action == "cancel":
        stats["cancelAcknowledged"] = int(stats.get("cancelAcknowledged", 0)) + 1
        stats["lastProgressAtTs"] = int(datetime.now(UTC).timestamp())
        scan_job.status = "cancelled"
        scan_job.finished_at = datetime.now(UTC)
        scan_job.stats = dict(stats)
        scan_job.control_request_json = None
        scan_job.checkpoint_json = None
        db.commit()
        db.refresh(scan_job)
        logger.info("Acknowledged cancel request for scan job %s", scan_job.id)
        return scan_job

    stats["pauseCount"] = int(stats.get("pauseCount", 0)) + 1
    stats["lastProgressAtTs"] = int(datetime.now(UTC).timestamp())
    scan_job.status = "paused"
    scan_job.finished_at = None
    scan_job.stats = dict(stats)
    scan_job.control_request_json = None
    scan_job.checkpoint_json = dict(checkpoint)
    db.commit()
    db.refresh(scan_job)
    logger.info(
        "Acknowledged pause request for scan job %s at checkpoint=%s",
        scan_job.id,
        checkpoint,
    )
    return scan_job


def select_files_after_checkpoint(
    discovered_files: list[DiscoveredFile],
    checkpoint: dict[str, Any],
) -> list[DiscoveredFile]:
    relative_path = checkpoint.get("last_completed_relative_path")
    archive_member_path = checkpoint.get("last_completed_archive_member_path")
    if not isinstance(relative_path, str):
        return discovered_files

    for index, discovered_file in enumerate(discovered_files):
        if (
            discovered_file.relative_path == relative_path
            and discovered_file.archive_member_path == archive_member_path
        ):
            return discovered_files[index + 1 :]

    return discovered_files
