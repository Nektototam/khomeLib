"""Top-level scan orchestrator."""

from __future__ import annotations

import logging
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.storage_paths import storage_root_fs_path
from app.db import set_session_statement_timeout
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanRequest
from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.archive import (
    ARCHIVE_FORMATS,
    SUPPORTED_FORMATS,
    discover_archive_members,
    try_fast_skip_unchanged_archive,
)
from app.services.ingestion.checkpoints import (
    build_scan_checkpoint,
    maybe_apply_scan_job_control,
    normalize_scan_checkpoint,
    select_files_after_checkpoint,
)
from app.services.ingestion.discovery import discover_supported_files
from app.services.ingestion.inpx import (
    inpx_requires_full_member_pass,
    load_inpx_catalog,
)
from app.services.ingestion.progress import (
    initialize_progress_persist_state,
    initialize_scan_job_heartbeat_state,
    initialize_scan_stats,
    mark_scan_job_heartbeat_persisted,
    maybe_log_scan_progress,
    maybe_persist_scan_job_heartbeat,
    maybe_persist_scan_job_progress,
)
from app.services.ingestion.upsert import (
    process_discovered_batch,
    reconcile_storage_root_missing_files,
)

logger = logging.getLogger(__name__)

SCAN_DB_BATCH_SIZE = 250
SCAN_BATCH_MAX_BYTES = 16 * 1024 * 1024


class _ScanBatchBuffer:
    def __init__(
        self,
        *,
        db: Session,
        scan_job: ScanJob,
        storage_root: StorageRoot,
        root_path: Any,
        payload: ScanRequest | None,
        stats: dict[str, Any],
        storage_root_index: int,
        progress_log_state: dict[str, Any],
        progress_persist_state: dict[str, Any],
        heartbeat_state: dict[str, Any],
        control_check_state: dict[str, float],
        inpx_catalog: Any,
    ) -> None:
        self.db = db
        self.scan_job = scan_job
        self.storage_root = storage_root
        self.root_path = root_path
        self.payload = payload
        self.stats = stats
        self.storage_root_index = storage_root_index
        self.progress_log_state = progress_log_state
        self.progress_persist_state = progress_persist_state
        self.heartbeat_state = heartbeat_state
        self.control_check_state = control_check_state
        self.inpx_catalog = inpx_catalog
        self.files: list[DiscoveredFile] = []
        self.buffered_bytes = 0

    def enqueue(
        self,
        discovered: DiscoveredFile,
        checkpoint: dict[str, Any],
    ) -> tuple[dict[str, Any], ScanJob | None]:
        self.files.append(discovered)
        if discovered.archive_member_bytes is not None:
            self.buffered_bytes += len(discovered.archive_member_bytes)
        if (
            len(self.files) >= SCAN_DB_BATCH_SIZE
            or self.buffered_bytes >= SCAN_BATCH_MAX_BYTES
        ):
            return self.flush(checkpoint)
        return checkpoint, None

    def flush(
        self,
        checkpoint: dict[str, Any],
    ) -> tuple[dict[str, Any], ScanJob | None]:
        if not self.files:
            return checkpoint, None
        batch = self.files
        self.files = []
        self.buffered_bytes = 0
        return process_discovered_batch(
            self.db,
            scan_job=self.scan_job,
            storage_root=self.storage_root,
            root_path=self.root_path,
            files=batch,
            payload=self.payload,
            stats=self.stats,
            storage_root_index=self.storage_root_index,
            progress_log_state=self.progress_log_state,
            progress_persist_state=self.progress_persist_state,
            heartbeat_state=self.heartbeat_state,
            control_check_state=self.control_check_state,
            checkpoint=checkpoint,
            inpx_catalog=self.inpx_catalog,
        )


def run_basic_scan(
    db: Session,
    scan_job: ScanJob,
    storage_roots: Iterable[StorageRoot],
    *,
    payload: ScanRequest | None = None,
) -> ScanJob:
    from app.core.config import get_settings

    set_session_statement_timeout(
        db,
        get_settings().scan_database_statement_timeout_ms,
    )
    storage_roots = list(storage_roots)
    stats = initialize_scan_stats(
        scan_job,
        payload=payload,
        requested_roots=len(storage_roots),
    )
    resume_checkpoint = normalize_scan_checkpoint(scan_job.checkpoint_json)
    checkpoint = resume_checkpoint or build_scan_checkpoint(
        storage_root_index=0,
        processed_files=int(stats.get("filesDiscovered", 0)),
        root_started=False,
    )
    progress_log_state: dict[str, Any] = {
        "last_logged_files": int(stats.get("filesDiscovered", 0)),
        "last_logged_at": datetime.now(UTC),
    }
    progress_persist_state = initialize_progress_persist_state(stats)
    heartbeat_state = initialize_scan_job_heartbeat_state(scan_job)
    scan_job.finished_at = None
    logger.info(
        (
            "Starting scan job %s (mode=%s, requested_roots=%s, max_files=%s, "
            "max_archive_members_per_archive=%s)"
        ),
        scan_job.id,
        payload.mode if payload is not None else scan_job.mode,
        len(storage_roots),
        payload.max_files if payload is not None else None,
        payload.max_archive_members_per_archive if payload is not None else None,
    )
    maybe_persist_scan_job_progress(
        db,
        scan_job,
        stats,
        progress_persist_state,
        status="running",
        checkpoint=checkpoint,
        force=True,
    )
    control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
    if control_result is not None:
        return control_result

    control_check_state: dict[str, float] = {"last_monotonic": 0.0}

    for storage_root_index, storage_root in enumerate(storage_roots):
        if (
            resume_checkpoint is not None
            and storage_root_index < int(resume_checkpoint.get("storage_root_index", 0))
        ):
            continue
        root_scan_started_at = datetime.now(UTC)
        checkpoint = build_scan_checkpoint(
            storage_root_index=storage_root_index,
            processed_files=int(stats.get("filesDiscovered", 0)),
            root_started=False,
        )
        control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
        if control_result is not None:
            return control_result

        root_checkpoint = (
            resume_checkpoint
            if resume_checkpoint is not None
            and int(resume_checkpoint.get("storage_root_index", -1)) == storage_root_index
            else None
        )
        resume_from_started_root = bool(root_checkpoint and root_checkpoint.get("root_started"))
        root_path = storage_root_fs_path(storage_root.root_path)
        if not root_path.exists() or not root_path.is_dir():
            stats["missingRoots"] += 1
            logger.warning(
                "Storage root %s (%s) is missing or not a directory: %s",
                storage_root.id,
                storage_root.name,
                root_path,
            )
            maybe_persist_scan_job_progress(
                db,
                scan_job,
                stats,
                progress_persist_state,
                checkpoint=checkpoint,
                force=True,
            )
            mark_scan_job_heartbeat_persisted(
                heartbeat_state,
                scan_job.heartbeat_at or datetime.now(UTC),
            )
            if root_checkpoint is not None:
                resume_checkpoint = None
            continue

        if not resume_from_started_root:
            stats["rootsScanned"] += 1
        logger.info(
            "Scanning storage root %s (%s) for scan job %s at %s (resume=%s)",
            storage_root.id,
            storage_root.name,
            scan_job.id,
            root_path,
            resume_from_started_root,
        )
        checkpoint = build_scan_checkpoint(
            storage_root_index=storage_root_index,
            processed_files=int(stats.get("filesDiscovered", 0)),
            root_started=True,
        )
        maybe_persist_scan_job_progress(
            db,
            scan_job,
            stats,
            progress_persist_state,
            checkpoint=checkpoint,
            force=True,
        )
        mark_scan_job_heartbeat_persisted(
            heartbeat_state,
            scan_job.heartbeat_at or datetime.now(UTC),
        )
        control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
        if control_result is not None:
            return control_result

        inpx_catalog = load_inpx_catalog(root_path)
        if not inpx_catalog.is_empty:
            stats["inpxFilesLoaded"] = int(stats.get("inpxFilesLoaded", 0)) + len(
                inpx_catalog.source_paths
            )
            stats["inpxRecordsLoaded"] = int(stats.get("inpxRecordsLoaded", 0)) + (
                inpx_catalog.record_count
            )

        incremental_archive_fast_skip_enabled = (
            payload is not None
            and payload.mode == "incremental"
            and payload.max_files is None
            and payload.max_archive_members_per_archive is None
            and root_checkpoint is None
            and not inpx_requires_full_member_pass(
                inpx_catalog,
                storage_root.last_scan_at,
            )
        )

        batch_buffer = _ScanBatchBuffer(
            db=db,
            scan_job=scan_job,
            storage_root=storage_root,
            root_path=root_path,
            payload=payload,
            stats=stats,
            storage_root_index=storage_root_index,
            progress_log_state=progress_log_state,
            progress_persist_state=progress_persist_state,
            heartbeat_state=heartbeat_state,
            control_check_state=control_check_state,
            inpx_catalog=inpx_catalog,
        )

        if root_checkpoint is not None:
            discovered_files = list(
                discover_supported_files(
                    root_path,
                    max_files=payload.max_files if payload is not None else None,
                    max_archive_members_per_archive=(
                        payload.max_archive_members_per_archive if payload is not None else None
                    ),
                    stats=stats,
                )
            )
            files_to_process = select_files_after_checkpoint(discovered_files, root_checkpoint)
            resume_checkpoint = None

            for file_path in files_to_process:
                checkpoint, control_result = batch_buffer.enqueue(file_path, checkpoint)
                if control_result is not None:
                    return control_result
            checkpoint, control_result = batch_buffer.flush(checkpoint)
            if control_result is not None:
                return control_result
        elif incremental_archive_fast_skip_enabled:
            for source_path in root_path.rglob("*"):
                control_result = maybe_apply_scan_job_control(
                    db,
                    scan_job,
                    stats,
                    checkpoint,
                    control_check_state=control_check_state,
                    force=False,
                )
                if control_result is not None:
                    return control_result
                if not source_path.is_file():
                    continue

                suffix = source_path.suffix.lower()
                if suffix in SUPPORTED_FORMATS:
                    relative_path = source_path.relative_to(root_path).as_posix()
                    checkpoint, control_result = batch_buffer.enqueue(
                        DiscoveredFile(
                            source_path=source_path,
                            relative_path=relative_path,
                            file_name=source_path.name,
                            suffix=suffix,
                            stem=source_path.stem,
                        ),
                        checkpoint,
                    )
                    if control_result is not None:
                        return control_result
                    continue

                if suffix not in ARCHIVE_FORMATS:
                    continue

                checkpoint, control_result = batch_buffer.flush(checkpoint)
                if control_result is not None:
                    return control_result

                fast_skip_result = try_fast_skip_unchanged_archive(
                    db,
                    storage_root=storage_root,
                    root_path=root_path,
                    archive_path=source_path,
                )
                if fast_skip_result is not None:
                    stats["filesDiscovered"] += fast_skip_result.member_count
                    stats["contentFilesSkipped"] = int(
                        stats.get("contentFilesSkipped", 0)
                    ) + fast_skip_result.member_count
                    stats["contentItemsRestored"] = int(
                        stats.get("contentItemsRestored", 0)
                    ) + fast_skip_result.restored_content_items
                    stats["archivesFastSkipped"] = int(
                        stats.get("archivesFastSkipped", 0)
                    ) + 1
                    storage_root.last_scan_at = datetime.now(UTC)
                    checkpoint = build_scan_checkpoint(
                        storage_root_index=storage_root_index,
                        processed_files=int(stats.get("filesDiscovered", 0)),
                        root_started=True,
                        relative_path=fast_skip_result.last_relative_path,
                        archive_member_path=fast_skip_result.last_archive_member_path,
                    )
                    maybe_persist_scan_job_heartbeat(scan_job, heartbeat_state)
                    maybe_persist_scan_job_progress(
                        db,
                        scan_job,
                        stats,
                        progress_persist_state,
                        checkpoint=checkpoint,
                    )
                    if isinstance(scan_job.heartbeat_at, datetime):
                        mark_scan_job_heartbeat_persisted(
                            heartbeat_state,
                            scan_job.heartbeat_at,
                        )
                    maybe_log_scan_progress(
                        scan_job,
                        storage_root,
                        stats,
                        checkpoint,
                        progress_log_state,
                    )
                    logger.info(
                        (
                            "Fast-skipped unchanged archive for scan job %s relative_path=%s "
                            "members=%s restored_items=%s"
                        ),
                        scan_job.id,
                        source_path.relative_to(root_path).as_posix(),
                        fast_skip_result.member_count,
                        fast_skip_result.restored_content_items,
                    )
                    continue

                for file_path in discover_archive_members(
                    source_path,
                    root_path=root_path,
                    max_files_remaining=None,
                    max_archive_members_per_archive=None,
                    load_archive_member_bytes=inpx_catalog.is_empty,
                    stats=stats,
                ):
                    checkpoint, control_result = batch_buffer.enqueue(file_path, checkpoint)
                    if control_result is not None:
                        return control_result
            checkpoint, control_result = batch_buffer.flush(checkpoint)
            if control_result is not None:
                return control_result
        else:
            for file_path in discover_supported_files(
                root_path,
                max_files=payload.max_files if payload is not None else None,
                max_archive_members_per_archive=(
                    payload.max_archive_members_per_archive if payload is not None else None
                ),
                load_archive_member_bytes=inpx_catalog.is_empty,
                stats=stats,
            ):
                checkpoint, control_result = batch_buffer.enqueue(file_path, checkpoint)
                if control_result is not None:
                    return control_result
            checkpoint, control_result = batch_buffer.flush(checkpoint)
            if control_result is not None:
                return control_result

        storage_root.last_scan_at = datetime.now(UTC)
        if not resume_from_started_root:
            reconcile_storage_root_missing_files(
                db,
                storage_root=storage_root,
                seen_cutoff=root_scan_started_at,
                stats=stats,
            )
        checkpoint = build_scan_checkpoint(
            storage_root_index=storage_root_index + 1,
            processed_files=int(stats.get("filesDiscovered", 0)),
            root_started=False,
        )
        maybe_persist_scan_job_progress(
            db,
            scan_job,
            stats,
            progress_persist_state,
            checkpoint=checkpoint,
            force=True,
        )
        mark_scan_job_heartbeat_persisted(
            heartbeat_state,
            scan_job.heartbeat_at or datetime.now(UTC),
        )
        logger.info(
            (
                "Finished storage root %s for scan job %s "
                "(files_discovered=%s, created=%s, updated=%s, skipped=%s, "
                "missing=%s, restored=%s)"
            ),
            storage_root.id,
            scan_job.id,
            stats.get("filesDiscovered", 0),
            stats.get("contentFilesCreated", 0),
            stats.get("contentFilesUpdated", 0),
            stats.get("contentFilesSkipped", 0),
            stats.get("contentFilesMarkedMissing", 0),
            stats.get("contentItemsRestored", 0),
        )

    control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
    if control_result is not None:
        return control_result

    scan_job.finished_at = datetime.now(UTC)
    scan_job.checkpoint_json = None
    scan_job.control_request_json = None
    final_status = "completed"
    if int(stats.get("rootsScanned", 0)) == 0 and int(stats.get("missingRoots", 0)) > 0:
        final_status = "error"
        stats["errorReason"] = "missingStorageRoots"
        stats["errorStage"] = "scan-root"
        stats["errorOccurredAt"] = scan_job.finished_at.isoformat()
        stats["errorMessage"] = (
            "None of the requested storage roots were accessible as directories."
        )
        stats["errors"] = int(stats.get("errors", 0)) + 1
        logger.error(
            "Scan job %s found no accessible storage roots (missingRoots=%s)",
            scan_job.id,
            stats.get("missingRoots"),
        )
    maybe_persist_scan_job_progress(
        db,
        scan_job,
        stats,
        progress_persist_state,
        status=final_status,
        force=True,
    )
    mark_scan_job_heartbeat_persisted(
        heartbeat_state,
        scan_job.heartbeat_at or datetime.now(UTC),
    )
    logger.info(
        "Finished scan job %s with status=%s stats=%s",
        scan_job.id,
        scan_job.status,
        scan_job.stats,
    )
    return scan_job
