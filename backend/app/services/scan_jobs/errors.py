"""Shared scan-job exceptions, constants, and small stat helpers."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

from app.models.scan_job import ScanJob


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

def _coerce_utc_datetime(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)
