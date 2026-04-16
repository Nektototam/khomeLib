from __future__ import annotations

import codecs
import logging
import mimetypes
import re
import zipfile
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from html import unescape
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

from charset_normalizer import from_bytes
from sqlalchemy import case, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import SessionLocal, set_session_statement_timeout
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.ingest_event import IngestEvent
from app.models.scan_job import ScanJob
from app.models.storage_root import StorageRoot
from app.schemas.admin import ScanRequest

SUPPORTED_FORMATS = {".fb2", ".epub", ".pdf", ".txt"}
ARCHIVE_FORMATS = {".zip"}
ARCHIVE_SUPPORTED_FORMATS = {".fb2"}
ARCHIVE_MEMBER_DELIMITER = "::"
MEDIA_FORMATS = {
    ".fb2": "fb2",
    ".epub": "epub",
    ".pdf": "pdf",
    ".txt": "txt",
}
LIFECYCLE_ACTIONS = {"pause", "cancel"}
logger = logging.getLogger(__name__)
SCAN_PROGRESS_LOG_EVERY_FILES = 250
SCAN_PROGRESS_LOG_MIN_SECONDS = 30
SCAN_PROGRESS_PERSIST_EVERY_FILES = 250
SCAN_PROGRESS_PERSIST_MIN_SECONDS = 90
SCAN_HEARTBEAT_MIN_SECONDS = 15
COMMON_TEXT_ENCODINGS = (
    "utf_8_sig",
    "utf_8",
    "cp1251",
    "windows_1251",
    "koi8_r",
    "cp866",
    "utf_16",
    "utf_16_le",
    "utf_16_be",
)
XML_ENCODING_PATTERN = re.compile(
    rb"^\s*<\?xml[^>]*encoding=[\"']\s*([A-Za-z0-9._-]+)\s*[\"']",
    flags=re.IGNORECASE,
)
HTML_META_CHARSET_PATTERN = re.compile(
    rb"<meta[^>]+charset=[\"']?\s*([A-Za-z0-9._-]+)",
    flags=re.IGNORECASE,
)
TEXT_ENCODING_ALIASES = {
    "utf8": ("utf_8", "utf_8_sig"),
    "utf_8": ("utf_8", "utf_8_sig"),
    "utf_8_sig": ("utf_8_sig", "utf_8"),
    "windows1251": ("windows_1251", "cp1251"),
    "windows_1251": ("windows_1251", "cp1251"),
    "cp1251": ("cp1251", "windows_1251"),
    "koi8r": ("koi8_r",),
    "koi8_r": ("koi8_r",),
    "cp866": ("cp866",),
    "utf16": ("utf_16", "utf_16_le", "utf_16_be"),
    "utf_16": ("utf_16", "utf_16_le", "utf_16_be"),
    "utf_16_le": ("utf_16_le", "utf_16"),
    "utf_16_be": ("utf_16_be", "utf_16"),
}


def summarize_exception(exc: BaseException) -> str:
    message = str(exc).strip()
    if not message:
        return exc.__class__.__name__
    return f"{exc.__class__.__name__}: {message}"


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
    storage_root: StorageRoot,
    stats: dict[str, Any],
    checkpoint: dict[str, Any] | None,
    progress_log_state: dict[str, Any],
) -> None:
    files_discovered = int(stats.get("filesDiscovered", 0))
    if files_discovered <= 0:
        return

    now = datetime.now(UTC)
    last_logged_files = int(progress_log_state.get("last_logged_files", 0))
    last_logged_at = progress_log_state.get("last_logged_at")
    if not isinstance(last_logged_at, datetime):
        last_logged_at = now

    enough_files = files_discovered - last_logged_files >= SCAN_PROGRESS_LOG_EVERY_FILES
    enough_time = (
        now - last_logged_at
    ).total_seconds() >= SCAN_PROGRESS_LOG_MIN_SECONDS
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


def should_persist_scan_job_heartbeat(heartbeat_state: dict[str, Any]) -> bool:
    last_heartbeat_at = heartbeat_state.get("last_heartbeat_at")
    if not isinstance(last_heartbeat_at, datetime):
        return True
    last_heartbeat_at = normalize_utc_datetime(last_heartbeat_at)
    return (
        datetime.now(UTC) - last_heartbeat_at
    ).total_seconds() >= SCAN_HEARTBEAT_MIN_SECONDS


def persist_scan_job_heartbeat(
    scan_job_id,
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
) -> bool:
    if not force and not should_persist_scan_job_heartbeat(heartbeat_state):
        return False

    heartbeat_at = persist_scan_job_heartbeat(scan_job.id)
    scan_job.heartbeat_at = heartbeat_at
    mark_scan_job_heartbeat_persisted(heartbeat_state, heartbeat_at)
    return True


def mark_progress_persisted(
    progress_persist_state: dict[str, Any],
    stats: dict[str, Any],
) -> None:
    progress_persist_state["last_persisted_files"] = int(
        stats.get("filesDiscovered", 0)
    )
    progress_persist_state["last_persisted_at"] = datetime.now(UTC)


def should_persist_scan_job_progress(
    stats: dict[str, Any],
    progress_persist_state: dict[str, Any],
) -> bool:
    files_discovered = int(stats.get("filesDiscovered", 0))
    last_persisted_files = int(progress_persist_state.get("last_persisted_files", 0))
    last_persisted_at = progress_persist_state.get("last_persisted_at")
    if not isinstance(last_persisted_at, datetime):
        last_persisted_at = datetime.now(UTC)

    enough_files = (
        files_discovered - last_persisted_files >= SCAN_PROGRESS_PERSIST_EVERY_FILES
    )
    enough_time = (
        datetime.now(UTC) - last_persisted_at
    ).total_seconds() >= SCAN_PROGRESS_PERSIST_MIN_SECONDS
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
) -> bool:
    if not force and status is None and not should_persist_scan_job_progress(
        stats,
        progress_persist_state,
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


@dataclass(slots=True)
class DiscoveredFile:
    source_path: Path
    relative_path: str
    file_name: str
    suffix: str
    stem: str
    archive_relative_path: str | None = None
    archive_member_path: str | None = None
    file_size_bytes: int | None = None
    source_file_size_bytes: int | None = None
    source_file_mtime: datetime | None = None
    source_file_ctime: datetime | None = None
    source_file_mtime_ns: int | None = None
    archive_member_bytes: bytes | None = None

    @property
    def is_archive_member(self) -> bool:
        return self.archive_member_path is not None


def resolve_content_file_archive_reference(
    content_file: ContentFile,
) -> tuple[str | None, str | None]:
    archive_relative_path = content_file.archive_relative_path
    archive_member_path = content_file.archive_member_path
    if isinstance(archive_relative_path, str) and archive_relative_path:
        if isinstance(archive_member_path, str) and archive_member_path:
            return archive_relative_path, archive_member_path

    raw_metadata = (
        content_file.raw_metadata_json
        if isinstance(content_file.raw_metadata_json, dict)
        else {}
    )
    archive_relative_path = raw_metadata.get("archivePath")
    archive_member_path = raw_metadata.get("archiveMemberPath")
    missing_archive_reference = not (
        isinstance(archive_relative_path, str)
        and archive_relative_path
        and isinstance(archive_member_path, str)
        and archive_member_path
    )
    if (
        missing_archive_reference
        and ARCHIVE_MEMBER_DELIMITER in content_file.relative_path
    ):
        archive_relative_path, archive_member_path = content_file.relative_path.split(
            ARCHIVE_MEMBER_DELIMITER,
            maxsplit=1,
        )

    return (
        (
            archive_relative_path
            if isinstance(archive_relative_path, str)
            else None
        ),
        archive_member_path if isinstance(archive_member_path, str) else None,
    )


@dataclass(slots=True)
class ExtractedMetadata:
    title: str | None = None
    summary: str | None = None
    language: str | None = None
    publication_year: int | None = None
    content_type: str | None = None
    has_cover: bool = False
    raw_metadata: dict[str, Any] | None = None

    @property
    def is_meaningful(self) -> bool:
        return any(
            value
            for value in [
                self.title,
                self.summary,
                self.language,
                self.publication_year,
                self.has_cover,
            ]
        )


@dataclass(slots=True)
class ExtractedText:
    full_text: str | None = None
    extraction_method: str | None = None
    language: str | None = None

    @property
    def has_text(self) -> bool:
        return bool(self.full_text and self.full_text.strip())


@dataclass(slots=True)
class IncrementalArchiveSkipResult:
    member_count: int
    restored_content_items: int
    last_relative_path: str | None = None
    last_archive_member_path: str | None = None


def run_basic_scan(
    db: Session,
    scan_job: ScanJob,
    storage_roots: Iterable[StorageRoot],
    *,
    payload: ScanRequest | None = None,
) -> ScanJob:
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

    for storage_root_index, storage_root in enumerate(storage_roots):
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
        root_path = Path(storage_root.root_path)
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

        incremental_archive_fast_skip_enabled = (
            payload is not None
            and payload.mode == "incremental"
            and payload.max_files is None
            and payload.max_archive_members_per_archive is None
            and root_checkpoint is None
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
                control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
                if control_result is not None:
                    return control_result
                checkpoint = process_discovered_file(
                    db,
                    scan_job=scan_job,
                    storage_root=storage_root,
                    root_path=root_path,
                    file_path=file_path,
                    payload=payload,
                    stats=stats,
                    storage_root_index=storage_root_index,
                    progress_log_state=progress_log_state,
                    progress_persist_state=progress_persist_state,
                    heartbeat_state=heartbeat_state,
                )
        elif incremental_archive_fast_skip_enabled:
            for source_path in root_path.rglob("*"):
                control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
                if control_result is not None:
                    return control_result
                if not source_path.is_file():
                    continue

                suffix = source_path.suffix.lower()
                if suffix in SUPPORTED_FORMATS:
                    relative_path = source_path.relative_to(root_path).as_posix()
                    checkpoint = process_discovered_file(
                        db,
                        scan_job=scan_job,
                        storage_root=storage_root,
                        root_path=root_path,
                        file_path=DiscoveredFile(
                            source_path=source_path,
                            relative_path=relative_path,
                            file_name=source_path.name,
                            suffix=suffix,
                            stem=source_path.stem,
                        ),
                        payload=payload,
                        stats=stats,
                        storage_root_index=storage_root_index,
                        progress_log_state=progress_log_state,
                        progress_persist_state=progress_persist_state,
                        heartbeat_state=heartbeat_state,
                    )
                    continue

                if suffix not in ARCHIVE_FORMATS:
                    continue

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
                    load_archive_member_bytes=True,
                    stats=stats,
                ):
                    control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
                    if control_result is not None:
                        return control_result
                    checkpoint = process_discovered_file(
                        db,
                        scan_job=scan_job,
                        storage_root=storage_root,
                        root_path=root_path,
                        file_path=file_path,
                        payload=payload,
                        stats=stats,
                        storage_root_index=storage_root_index,
                        progress_log_state=progress_log_state,
                        progress_persist_state=progress_persist_state,
                        heartbeat_state=heartbeat_state,
                    )
        else:
            for file_path in discover_supported_files(
                root_path,
                max_files=payload.max_files if payload is not None else None,
                max_archive_members_per_archive=(
                    payload.max_archive_members_per_archive if payload is not None else None
                ),
                stats=stats,
            ):
                control_result = maybe_apply_scan_job_control(db, scan_job, stats, checkpoint)
                if control_result is not None:
                    return control_result
                checkpoint = process_discovered_file(
                    db,
                    scan_job=scan_job,
                    storage_root=storage_root,
                    root_path=root_path,
                    file_path=file_path,
                    payload=payload,
                    stats=stats,
                    storage_root_index=storage_root_index,
                    progress_log_state=progress_log_state,
                    progress_persist_state=progress_persist_state,
                    heartbeat_state=heartbeat_state,
                )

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
    maybe_persist_scan_job_progress(
        db,
        scan_job,
        stats,
        progress_persist_state,
        status="completed",
        force=True,
    )
    mark_scan_job_heartbeat_persisted(
        heartbeat_state,
        scan_job.heartbeat_at or datetime.now(UTC),
    )
    logger.info("Completed scan job %s with stats=%s", scan_job.id, scan_job.stats)
    return scan_job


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
) -> ScanJob | None:
    db.refresh(scan_job)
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


def initialize_scan_stats(
    scan_job: ScanJob,
    *,
    payload: ScanRequest | None,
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
) -> None:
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
    set_session_statement_timeout(
        db,
        get_settings().scan_database_statement_timeout_ms,
    )


def discover_supported_files(
    root_path: Path,
    *,
    max_files: int | None = None,
    max_archive_members_per_archive: int | None = None,
    stats: dict[str, Any] | None = None,
) -> Iterable[DiscoveredFile]:
    discovered_files = 0

    def limit_reached() -> bool:
        return max_files is not None and discovered_files >= max_files

    for file_path in root_path.rglob("*"):
        if limit_reached():
            if stats is not None:
                stats["scanLimitReached"] = 1
            break

        if not file_path.is_file():
            continue

        suffix = file_path.suffix.lower()
        if suffix in SUPPORTED_FORMATS:
            relative_path = file_path.relative_to(root_path).as_posix()
            discovered_files += 1
            yield DiscoveredFile(
                source_path=file_path,
                relative_path=relative_path,
                file_name=file_path.name,
                suffix=suffix,
                stem=file_path.stem,
            )
            if limit_reached() and stats is not None:
                stats["scanLimitReached"] = 1
            continue

        if suffix not in ARCHIVE_FORMATS:
            continue

        remaining_files = max_files - discovered_files if max_files is not None else None
        for discovered_file in discover_archive_members(
            file_path,
            root_path=root_path,
            max_files_remaining=remaining_files,
            max_archive_members_per_archive=max_archive_members_per_archive,
            stats=stats,
        ):
            discovered_files += 1
            yield discovered_file


def discover_archive_members(
    archive_path: Path,
    *,
    root_path: Path,
    max_files_remaining: int | None,
    max_archive_members_per_archive: int | None,
    load_archive_member_bytes: bool = False,
    stats: dict[str, Any] | None = None,
) -> Iterable[DiscoveredFile]:
    archive_relative_path = archive_path.relative_to(root_path).as_posix()
    yielded_members = 0
    archive_stat = archive_path.stat()
    archive_file_mtime = datetime.fromtimestamp(archive_stat.st_mtime, tz=UTC)
    archive_file_ctime = datetime.fromtimestamp(archive_stat.st_ctime, tz=UTC)
    try:
        with zipfile.ZipFile(archive_path) as archive:
            if stats is not None:
                stats["archivesScanned"] += 1

            archive_members_seen = 0
            for member_info in sorted(archive.infolist(), key=lambda item: item.filename):
                if max_files_remaining is not None and yielded_members >= max_files_remaining:
                    if stats is not None:
                        stats["scanLimitReached"] = 1
                    break
                if member_info.is_dir():
                    continue
                member_path = member_info.filename.replace("\\", "/")
                member_suffix = Path(member_path).suffix.lower()
                if member_suffix not in ARCHIVE_SUPPORTED_FORMATS:
                    continue

                archive_members_seen += 1
                if (
                    max_archive_members_per_archive is not None
                    and archive_members_seen > max_archive_members_per_archive
                ):
                    if stats is not None:
                        stats["scanLimitReached"] = 1
                    break

                yielded_members += 1
                archive_member_bytes = None
                if load_archive_member_bytes:
                    archive_member_bytes = archive.read(member_info)
                yield DiscoveredFile(
                    source_path=archive_path,
                    relative_path=(
                        f"{archive_relative_path}{ARCHIVE_MEMBER_DELIMITER}{member_path}"
                    ),
                    file_name=Path(member_path).name,
                    suffix=member_suffix,
                    stem=Path(member_path).stem,
                    archive_relative_path=archive_relative_path,
                    archive_member_path=member_path,
                    file_size_bytes=member_info.file_size,
                    source_file_size_bytes=archive_stat.st_size,
                    source_file_mtime=archive_file_mtime,
                    source_file_ctime=archive_file_ctime,
                    source_file_mtime_ns=archive_stat.st_mtime_ns,
                    archive_member_bytes=archive_member_bytes,
                )
    except (OSError, zipfile.BadZipFile) as exc:
        logger.warning(
            (
                "Skipping unreadable archive during discovery relative_path=%s "
                "source_path=%s error=%s"
            ),
            archive_relative_path,
            archive_path,
            summarize_exception(exc),
        )


def upsert_discovered_file(
    db: Session,
    storage_root: StorageRoot,
    root_path: Path,
    file_path: DiscoveredFile,
    *,
    skip_unchanged: bool = False,
) -> tuple[ContentFile, bool, bool, bool, bool]:
    relative_path = file_path.relative_path
    stat_result = None
    if (
        file_path.source_file_size_bytes is None
        or file_path.source_file_mtime is None
        or file_path.source_file_ctime is None
        or file_path.source_file_mtime_ns is None
    ):
        stat_result = file_path.source_path.stat()

    source_file_size = (
        file_path.source_file_size_bytes
        if file_path.source_file_size_bytes is not None
        else stat_result.st_size
    )
    source_file_mtime_ns = (
        file_path.source_file_mtime_ns
        if file_path.source_file_mtime_ns is not None
        else stat_result.st_mtime_ns
    )
    current_file_size = (
        file_path.file_size_bytes
        if file_path.file_size_bytes is not None
        else source_file_size
    )
    current_file_mtime = (
        file_path.source_file_mtime
        if file_path.source_file_mtime is not None
        else datetime.fromtimestamp(stat_result.st_mtime, tz=UTC)
    )
    current_file_ctime = (
        file_path.source_file_ctime
        if file_path.source_file_ctime is not None
        else datetime.fromtimestamp(stat_result.st_ctime, tz=UTC)
    )
    current_signature = build_discovered_file_signature(
        file_path,
        source_file_size=source_file_size,
        source_file_mtime_ns=source_file_mtime_ns,
        current_file_size=current_file_size,
    )
    existing_file = db.scalar(
        select(ContentFile).where(
            ContentFile.storage_root_id == storage_root.id,
            ContentFile.relative_path == relative_path,
        )
    )
    created_content_item = False
    created_content_file = False
    restored_content_item = False
    guessed_mime_type = mimetypes.guess_type(file_path.file_name)[0]

    if skip_unchanged and existing_file is not None and is_existing_content_file_unchanged(
        existing_file,
        file_path=file_path,
        current_file_size=current_file_size,
        current_file_mtime=current_file_mtime,
        current_signature=current_signature,
    ):
        restored_content_item = False
        if existing_file.content_item is not None and existing_file.content_item.is_deleted:
            existing_file.content_item.is_deleted = False
            restored_content_item = True
        existing_file.absolute_path_cache = str(file_path.source_path)
        existing_file.file_name = file_path.file_name
        existing_file.extension = file_path.suffix.lower() or None
        existing_file.media_format = MEDIA_FORMATS.get(file_path.suffix.lower())
        existing_file.mime_type = guessed_mime_type
        existing_file.file_size_bytes = current_file_size
        existing_file.file_mtime = current_file_mtime
        existing_file.file_ctime = current_file_ctime
        existing_file.is_available = not file_path.is_archive_member
        existing_file.last_seen_at = datetime.now(UTC)
        existing_file.content_signature = current_signature
        db.flush()
        return existing_file, False, False, True, restored_content_item

    extracted_metadata, extracted_text = extract_metadata_and_text(
        file_path,
        storage_root,
    )

    extract_status = infer_extract_status(file_path)
    raw_metadata_json = {
        "discovery": "zip-archive-scan" if file_path.is_archive_member else "basic-scan",
        "metadataExtracted": extracted_metadata.is_meaningful,
        "textExtracted": extracted_text.has_text,
        "title": extracted_metadata.title,
        "language": extracted_metadata.language,
        "publicationYear": extracted_metadata.publication_year,
        "charCount": len(extracted_text.full_text or ""),
        **(extracted_metadata.raw_metadata or {}),
    }
    if file_path.is_archive_member:
        raw_metadata_json.update(
            {
                "archiveBacked": True,
                "archivePath": file_path.archive_relative_path,
                "archiveMemberPath": file_path.archive_member_path,
            }
        )

    content_item = existing_file.content_item if existing_file is not None else None
    if content_item is None:
        title = extracted_metadata.title or humanize_title(file_path.stem)
        summary = extracted_metadata.summary
        searchable_metadata_text = build_searchable_metadata_text(
            title=title,
            summary=summary,
            annotation=summary,
            description=None,
            raw_metadata=raw_metadata_json,
        )
        content_item = ContentItem(
            storage_root_id=storage_root.id,
            content_type=extracted_metadata.content_type
            or infer_content_type(storage_root, file_path),
            title=title,
            normalized_title=title.casefold(),
            language=extracted_metadata.language,
            summary=summary,
            annotation=summary,
            publication_year=extracted_metadata.publication_year,
            searchable_metadata_text=searchable_metadata_text,
            has_text=extracted_text.has_text,
            ingest_status="indexed" if extracted_text.has_text else "partial",
            has_cover=extracted_metadata.has_cover,
            metadata_quality="normalized" if extracted_metadata.is_meaningful else "raw",
        )
        db.add(content_item)
        db.flush()
        created_content_item = True
    else:
        if content_item.is_deleted:
            content_item.is_deleted = False
            restored_content_item = True
        apply_extracted_metadata(content_item, extracted_metadata, file_path)
        apply_extracted_text_state(content_item, extracted_text)
        searchable_metadata_text = build_searchable_metadata_text(
            title=content_item.title,
            summary=content_item.summary,
            annotation=content_item.annotation,
            description=content_item.description,
            raw_metadata=raw_metadata_json,
        )
        if content_item.searchable_metadata_text != searchable_metadata_text:
            content_item.searchable_metadata_text = searchable_metadata_text

    if existing_file is None:
        content_file = ContentFile(
            content_item_id=content_item.id,
            storage_root_id=storage_root.id,
            relative_path=relative_path,
            archive_relative_path=file_path.archive_relative_path,
            archive_member_path=file_path.archive_member_path,
            absolute_path_cache=str(file_path.source_path),
            file_name=file_path.file_name,
            extension=file_path.suffix.lower() or None,
            media_format=MEDIA_FORMATS.get(file_path.suffix.lower()),
            mime_type=guessed_mime_type,
            file_size_bytes=current_file_size,
            file_mtime=current_file_mtime,
            file_ctime=current_file_ctime,
            content_signature=current_signature,
            extract_status=extract_status,
            is_available=not file_path.is_archive_member,
            is_primary=not has_primary_file(db, content_item.id),
            last_seen_at=datetime.now(UTC),
            discovered_at=datetime.now(UTC),
            indexed_at=datetime.now(UTC),
            raw_metadata_json=raw_metadata_json,
        )
        db.add(content_file)
        db.flush()
        created_content_file = True
    else:
        content_file = existing_file
        content_file.archive_relative_path = file_path.archive_relative_path
        content_file.archive_member_path = file_path.archive_member_path
        content_file.absolute_path_cache = str(file_path.source_path)
        content_file.file_name = file_path.file_name
        content_file.extension = file_path.suffix.lower() or None
        content_file.media_format = MEDIA_FORMATS.get(file_path.suffix.lower())
        content_file.mime_type = guessed_mime_type
        content_file.file_size_bytes = current_file_size
        content_file.file_mtime = current_file_mtime
        content_file.file_ctime = current_file_ctime
        content_file.content_signature = current_signature
        content_file.extract_status = extract_status
        content_file.is_available = not file_path.is_archive_member
        content_file.last_seen_at = datetime.now(UTC)
        content_file.indexed_at = datetime.now(UTC)
        content_file.raw_metadata_json = raw_metadata_json

    upsert_content_text_metadata(db, content_item, content_file, extracted_text)

    if content_file.is_primary:
        content_item.canonical_file_id = content_file.id
    db.flush()
    return (
        content_file,
        created_content_item,
        created_content_file,
        False,
        restored_content_item,
    )


def reconcile_storage_root_missing_files(
    db: Session,
    *,
    storage_root: StorageRoot,
    seen_cutoff: datetime,
    stats: dict[str, Any],
) -> None:
    stale_files_stmt = select(ContentFile).where(
        ContentFile.storage_root_id == storage_root.id,
        (ContentFile.last_seen_at.is_(None)) | (ContentFile.last_seen_at < seen_cutoff),
    )
    stale_files = list(db.scalars(stale_files_stmt))
    if not stale_files:
        return

    affected_item_ids = {content_file.content_item_id for content_file in stale_files}
    for content_file in stale_files:
        content_file.is_available = False

    stats["contentFilesMarkedMissing"] = int(
        stats.get("contentFilesMarkedMissing", 0)
    ) + len(stale_files)

    affected_items = list(
        db.scalars(select(ContentItem).where(ContentItem.id.in_(affected_item_ids)))
    )
    for content_item in affected_items:
        has_seen_file = any(
            was_seen_after_cutoff(content_file.last_seen_at, seen_cutoff)
            for content_file in content_item.content_files
        )
        if has_seen_file:
            continue
        if not content_item.is_deleted:
            content_item.is_deleted = True
            stats["contentItemsMarkedDeleted"] = int(
                stats.get("contentItemsMarkedDeleted", 0)
            ) + 1

    logger.info(
        (
            "Reconciled missing files for storage root %s: "
            "files_marked_missing=%s, items_marked_deleted=%s"
        ),
        storage_root.id,
        len(stale_files),
        stats.get("contentItemsMarkedDeleted", 0),
    )


def was_seen_after_cutoff(last_seen_at: datetime | None, seen_cutoff: datetime) -> bool:
    if last_seen_at is None:
        return False

    normalized_last_seen = last_seen_at
    normalized_cutoff = seen_cutoff
    if normalized_last_seen.tzinfo is None and normalized_cutoff.tzinfo is not None:
        normalized_cutoff = normalized_cutoff.replace(tzinfo=None)
    elif normalized_last_seen.tzinfo is not None and normalized_cutoff.tzinfo is None:
        normalized_last_seen = normalized_last_seen.replace(tzinfo=None)

    return normalized_last_seen >= normalized_cutoff


def build_discovered_file_signature(
    file_path: DiscoveredFile,
    *,
    source_file_size: int,
    source_file_mtime_ns: int,
    current_file_size: int,
) -> str:
    return "|".join(
        [
            "v1",
            str(source_file_size),
            str(source_file_mtime_ns),
            str(current_file_size),
            file_path.archive_relative_path or "",
            file_path.archive_member_path or "",
        ]
    )


def parse_discovered_file_signature(
    value: str | None,
) -> tuple[int, int, int, str, str] | None:
    if not isinstance(value, str):
        return None

    parts = value.split("|", 5)
    if len(parts) != 6 or parts[0] != "v1":
        return None

    try:
        return int(parts[1]), int(parts[2]), int(parts[3]), parts[4], parts[5]
    except ValueError:
        return None


def try_fast_skip_unchanged_archive(
    db: Session,
    *,
    storage_root: StorageRoot,
    root_path: Path,
    archive_path: Path,
) -> IncrementalArchiveSkipResult | None:
    archive_relative_path = archive_path.relative_to(root_path).as_posix()
    archive_filters = (
        ContentFile.storage_root_id == storage_root.id,
        ContentFile.archive_relative_path == archive_relative_path,
    )
    problematic_condition = or_(
        ContentFile.extract_status == "error",
        ContentFile.parse_error.is_not(None),
        ContentFile.content_signature.is_(None),
    )

    aggregate_row = db.execute(
        select(
            func.count().label("member_count"),
            func.sum(
                case(
                    (problematic_condition, 1),
                    else_=0,
                )
            ).label("problematic_members"),
            func.min(ContentFile.content_signature).label("sample_signature"),
            func.max(ContentFile.archive_member_path).label("last_archive_member_path"),
        )
        .where(*archive_filters)
    ).one()

    member_count = int(aggregate_row.member_count or 0)
    if member_count <= 0:
        return None

    sample_signature = aggregate_row.sample_signature
    if sample_signature is None:
        return None

    problematic_members = int(aggregate_row.problematic_members or 0)
    if int(problematic_members or 0) > 0:
        return None

    parsed_signature = parse_discovered_file_signature(sample_signature)
    if parsed_signature is None:
        return None

    source_stat = archive_path.stat()
    source_file_size, source_file_mtime_ns, _, signature_archive_relative_path, _ = (
        parsed_signature
    )
    if (
        source_file_size != source_stat.st_size
        or source_file_mtime_ns != source_stat.st_mtime_ns
        or signature_archive_relative_path != archive_relative_path
    ):
        return None

    last_archive_member_path = aggregate_row.last_archive_member_path
    last_relative_path = None
    if isinstance(last_archive_member_path, str) and last_archive_member_path:
        last_relative_path = (
            f"{archive_relative_path}{ARCHIVE_MEMBER_DELIMITER}{last_archive_member_path}"
        )

    current_file_mtime = datetime.fromtimestamp(source_stat.st_mtime, tz=UTC)
    current_file_ctime = datetime.fromtimestamp(source_stat.st_ctime, tz=UTC)
    seen_at = datetime.now(UTC)
    db.execute(
        update(ContentFile)
        .where(*archive_filters)
        .values(
            absolute_path_cache=str(archive_path),
            file_mtime=current_file_mtime,
            file_ctime=current_file_ctime,
            last_seen_at=seen_at,
        )
    )
    affected_item_ids = (
        select(ContentFile.content_item_id)
        .where(*archive_filters)
        .distinct()
    )
    restored_items_result = db.execute(
        update(ContentItem)
        .where(
            ContentItem.id.in_(affected_item_ids),
            ContentItem.is_deleted.is_(True),
        )
        .values(is_deleted=False)
    )

    return IncrementalArchiveSkipResult(
        member_count=member_count,
        restored_content_items=int(restored_items_result.rowcount or 0),
        last_relative_path=last_relative_path,
        last_archive_member_path=last_archive_member_path,
    )


def is_existing_content_file_unchanged(
    existing_file: ContentFile,
    *,
    file_path: DiscoveredFile,
    current_file_size: int,
    current_file_mtime: datetime,
    current_signature: str,
) -> bool:
    if existing_file.extract_status == "error" or existing_file.parse_error:
        return False

    if existing_file.content_signature:
        return existing_file.content_signature == current_signature

    if existing_file.file_size_bytes != current_file_size:
        return False

    existing_file_mtime_ts = int(existing_file.file_mtime.timestamp())
    current_file_mtime_ts = int(current_file_mtime.timestamp())
    if existing_file_mtime_ts != current_file_mtime_ts:
        return False

    if file_path.is_archive_member:
        existing_archive_relative_path, existing_archive_member_path = (
            resolve_content_file_archive_reference(existing_file)
        )
        if existing_archive_relative_path != file_path.archive_relative_path:
            return False
        if existing_archive_member_path != file_path.archive_member_path:
            return False

    return True


def process_discovered_file(
    db: Session,
    *,
    scan_job: ScanJob,
    storage_root: StorageRoot,
    root_path: Path,
    file_path: DiscoveredFile,
    payload: ScanRequest | None,
    stats: dict[str, Any],
    storage_root_index: int,
    progress_log_state: dict[str, Any],
    progress_persist_state: dict[str, Any],
    heartbeat_state: dict[str, Any],
) -> dict[str, Any]:
    scan_job_id = scan_job.id
    storage_root_id = storage_root.id
    storage_root_name = storage_root.name
    stats["filesDiscovered"] += 1
    try:
        (
            content_file,
            created_content_item,
            created_content_file,
            skipped_unchanged,
            restored_content_item,
        ) = upsert_discovered_file(
            db,
            storage_root,
            root_path,
            file_path,
            skip_unchanged=(payload is not None and payload.mode == "incremental"),
        )
    except Exception:
        logger.exception(
            (
                "Scan job %s failed while ingesting file relative_path=%s "
                "archive_member=%s source_path=%s storage_root=%s (%s)"
            ),
            scan_job_id,
            file_path.relative_path,
            file_path.archive_member_path,
            file_path.source_path,
            storage_root_id,
            storage_root_name,
        )
        raise

    if skipped_unchanged:
        stats["contentFilesSkipped"] = int(stats.get("contentFilesSkipped", 0)) + 1
    else:
        if created_content_item:
            stats["contentItemsCreated"] += 1
        if created_content_file:
            stats["contentFilesCreated"] += 1
        else:
            stats["contentFilesUpdated"] += 1
        if restored_content_item:
            stats["contentItemsRestored"] = int(stats.get("contentItemsRestored", 0)) + 1

        if content_file.raw_metadata_json.get("metadataExtracted"):
            stats["metadataExtracted"] += 1
        if content_file.raw_metadata_json.get("textExtracted"):
            stats["textsExtracted"] += 1

        db.add(build_ingest_summary_event(content_file))
        stats["ingestEventsCreated"] += 1

    storage_root.last_scan_at = datetime.now(UTC)
    maybe_persist_scan_job_heartbeat(scan_job, heartbeat_state)
    checkpoint = build_scan_checkpoint(
        storage_root_index=storage_root_index,
        processed_files=int(stats.get("filesDiscovered", 0)),
        root_started=True,
        relative_path=file_path.relative_path,
        archive_member_path=file_path.archive_member_path,
    )
    maybe_persist_scan_job_progress(
        db,
        scan_job,
        stats,
        progress_persist_state,
        checkpoint=checkpoint,
    )
    if isinstance(scan_job.heartbeat_at, datetime):
        mark_scan_job_heartbeat_persisted(heartbeat_state, scan_job.heartbeat_at)
    maybe_log_scan_progress(
        scan_job,
        storage_root,
        stats,
        checkpoint,
        progress_log_state,
    )
    return checkpoint


def apply_extracted_metadata(
    content_item: ContentItem,
    extracted_metadata: ExtractedMetadata,
    file_path: DiscoveredFile,
) -> None:
    content_item.content_type = extracted_metadata.content_type or content_item.content_type
    content_item.title = (
        extracted_metadata.title or content_item.title or humanize_title(file_path.stem)
    )
    content_item.normalized_title = content_item.title.casefold()
    content_item.language = extracted_metadata.language or content_item.language
    content_item.summary = extracted_metadata.summary or content_item.summary
    content_item.annotation = extracted_metadata.summary or content_item.annotation
    content_item.publication_year = (
        extracted_metadata.publication_year or content_item.publication_year
    )
    content_item.has_cover = extracted_metadata.has_cover or content_item.has_cover
    if extracted_metadata.is_meaningful:
        content_item.metadata_quality = "normalized"


def apply_extracted_text_state(content_item: ContentItem, extracted_text: ExtractedText) -> None:
    content_item.has_text = extracted_text.has_text
    content_item.ingest_status = "indexed" if extracted_text.has_text else "partial"


def upsert_content_text_metadata(
    db: Session,
    content_item: ContentItem,
    content_file: ContentFile,
    extracted_text: ExtractedText,
) -> None:
    existing_text = db.scalar(
        select(ContentText).where(ContentText.source_file_id == content_file.id)
    )
    if not extracted_text.has_text:
        if existing_text is not None:
            existing_text.full_text = None
            existing_text.char_count = 0
            existing_text.token_estimate = 0
            existing_text.extraction_method = extracted_text.extraction_method
            existing_text.language = extracted_text.language
        return None

    full_text = extracted_text.full_text or ""
    token_estimate = estimate_tokens(full_text)
    if existing_text is None:
        content_text = ContentText(
            content_item_id=content_item.id,
            source_file_id=content_file.id,
            extraction_method=extracted_text.extraction_method,
            language=extracted_text.language or content_item.language,
            # raw text is never persisted; runtime artifacts are materialized on demand
            full_text=None,
            char_count=len(full_text),
            token_estimate=token_estimate,
        )
        db.add(content_text)
        db.flush()
    else:
        content_text = existing_text
        content_text.extraction_method = extracted_text.extraction_method
        content_text.language = extracted_text.language or content_item.language
        content_text.full_text = None
        content_text.char_count = len(full_text)
        content_text.token_estimate = token_estimate
    return None


def has_primary_file(db: Session, content_item_id) -> bool:
    existing_primary = db.scalar(
        select(ContentFile.id).where(
            ContentFile.content_item_id == content_item_id,
            ContentFile.is_primary.is_(True),
        )
    )
    return existing_primary is not None


def infer_content_type(storage_root: StorageRoot, file_path: DiscoveredFile) -> str:
    if storage_root.source_type == "documents" or file_path.suffix.lower() in {".pdf", ".txt"}:
        return "document"
    return "book"


def infer_extract_status(file_path: DiscoveredFile) -> str:
    return "indexed" if file_path.suffix.lower() in SUPPORTED_FORMATS else "unsupported"


def humanize_title(stem: str) -> str:
    normalized = stem.replace("_", " ").replace("-", " ").strip()
    return normalized.title() if normalized else stem


METADATA_SUMMARY_MAX_CHARS = 4096
SEARCHABLE_METADATA_LABEL_MAX_CHARS = 512
SEARCHABLE_METADATA_TEXT_MAX_CHARS = 8192


def clamp_metadata_text(value: str | None, *, max_chars: int) -> str | None:
    if not isinstance(value, str):
        return None

    normalized = normalize_text(value)
    if not normalized:
        return None
    if len(normalized) <= max_chars:
        return normalized

    truncated = normalized[: max_chars - 1].rstrip()
    return f"{truncated}…" if truncated else normalized[:max_chars]


def extract_metadata_and_text(
    file_path: DiscoveredFile,
    storage_root: StorageRoot,
) -> tuple[ExtractedMetadata, ExtractedText]:
    suffix = file_path.suffix.lower()
    if suffix == ".fb2":
        return extract_fb2_content(file_path)
    return extract_metadata(file_path, storage_root), extract_text(file_path, storage_root)


def extract_text(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedText:
    suffix = file_path.suffix.lower()
    if suffix == ".fb2":
        return extract_fb2_text(file_path)
    if suffix == ".epub":
        return extract_epub_text(file_path)
    if suffix == ".pdf" and not file_path.is_archive_member:
        return extract_pdf_text(file_path, storage_root)
    if suffix == ".txt" and not file_path.is_archive_member:
        return extract_txt_text(file_path, storage_root)
    return ExtractedText()


def extract_metadata(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedMetadata:
    suffix = file_path.suffix.lower()
    if suffix == ".fb2":
        return extract_fb2_metadata(file_path)
    if suffix == ".epub":
        return extract_epub_metadata(file_path)
    if suffix == ".pdf" and not file_path.is_archive_member:
        return extract_pdf_metadata(file_path, storage_root)
    if suffix == ".txt" and not file_path.is_archive_member:
        return extract_txt_metadata(file_path, storage_root)
    return ExtractedMetadata(content_type=infer_content_type(storage_root, file_path))


def extract_fb2_content(file_path: DiscoveredFile) -> tuple[ExtractedMetadata, ExtractedText]:
    tree = parse_fb2_tree(file_path)
    return build_fb2_metadata_from_tree(tree), build_fb2_text_from_tree(tree)


def extract_fb2_metadata(file_path: DiscoveredFile) -> ExtractedMetadata:
    return build_fb2_metadata_from_tree(parse_fb2_tree(file_path))


def build_fb2_metadata_from_tree(
    tree: ElementTree.ElementTree | None,
) -> ExtractedMetadata:
    if tree is None:
        return ExtractedMetadata(content_type="book")

    book_title = find_xml_text(tree, ".//{*}book-title")
    annotation_parts = [
        normalize_text(
            " ".join(
                text.strip()
                for text in element.itertext()
                if text and text.strip()
            )
        )
        for element in tree.findall(".//{*}annotation/{*}p")
        if normalize_text(
            " ".join(
                text.strip()
                for text in element.itertext()
                if text and text.strip()
            )
        )
    ]
    language = find_xml_text(tree, ".//{*}lang")
    source_language = find_xml_text(tree, ".//{*}src-lang")
    date_text = find_xml_text(tree, ".//{*}date")
    publication_year = extract_year(date_text)
    has_cover = bool(tree.findall(".//{*}coverpage/{*}image"))
    authors = extract_fb2_people(tree, ".//{*}title-info/{*}author", "author")
    translators = extract_fb2_people(tree, ".//{*}title-info/{*}translator", "translator")
    contributors = dedupe_contributors([*authors, *translators])
    original_title = find_xml_text(tree, ".//{*}src-title-info/{*}book-title")
    genres = extract_fb2_genres(tree)
    keywords = extract_fb2_keywords(tree)
    publisher = find_xml_text(tree, ".//{*}publish-info/{*}publisher")
    identifiers = extract_fb2_identifiers(tree)
    document_info = extract_fb2_document_info(tree)

    sequence = tree.find(".//{*}title-info/{*}sequence")
    series_name = sequence.attrib.get("name", "").strip() if sequence is not None else None
    series_position = extract_float(sequence.attrib.get("number")) if sequence is not None else None
    summary = clamp_metadata_text(
        " ".join(annotation_parts) or None,
        max_chars=METADATA_SUMMARY_MAX_CHARS,
    )
    bibliographic_metadata = {
        "titles": {"original": original_title},
        "contributors": contributors,
        "series": {"name": series_name, "position": series_position},
        "genres": genres,
        "keywords": keywords,
        "languages": {
            "current": language,
            "source": source_language,
        },
        "publication": {
            "year": publication_year,
            "rawDate": date_text,
        },
        "publisher": publisher,
        "identifiers": identifiers,
        "documentInfo": document_info,
    }
    bibliographic_metadata["searchableLabels"] = build_searchable_labels(
        title=book_title,
        summary=summary,
        annotation=summary,
        description=None,
        raw_metadata={"bibliographic": bibliographic_metadata},
    )

    return ExtractedMetadata(
        title=book_title,
        summary=summary,
        language=language,
        publication_year=publication_year,
        content_type="book",
        has_cover=has_cover,
        raw_metadata={
            "sourceFormat": "fb2",
            "authors": authors,
            "translators": translators,
            "seriesName": series_name,
            "seriesPosition": series_position,
            "originalTitle": original_title,
            "genres": [genre["label"] for genre in genres if genre.get("label")],
            "keywords": keywords,
            "sourceLanguage": source_language,
            "rawPublicationDate": date_text,
            "publisher": publisher,
            "identifiers": identifiers,
            "bibliographic": bibliographic_metadata,
        },
    )


def extract_epub_metadata(file_path: DiscoveredFile) -> ExtractedMetadata:
    try:
        with zipfile.ZipFile(file_path.source_path) as archive:
            container_xml = archive.read("META-INF/container.xml")
            container_root = parse_xml_bytes(container_xml).getroot()
            rootfile = container_root.find(".//{*}rootfile")
            rootfile_path = rootfile.attrib.get("full-path") if rootfile is not None else None
    except (KeyError, OSError, zipfile.BadZipFile, ElementTree.ParseError) as exc:
        logger.warning(
            "Failed to read EPUB container relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type="book")

    if rootfile_path is None:
        return ExtractedMetadata(content_type="book")

    try:
        with zipfile.ZipFile(file_path.source_path) as archive:
            package_root = parse_xml_bytes(archive.read(rootfile_path)).getroot()
    except (KeyError, OSError, zipfile.BadZipFile, ElementTree.ParseError) as exc:
        logger.warning(
            "Failed to parse EPUB package relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type="book")

    title = find_xml_text(package_root, ".//{*}title")
    language = find_xml_text(package_root, ".//{*}language")
    summary = clamp_metadata_text(
        find_xml_text(package_root, ".//{*}description"),
        max_chars=METADATA_SUMMARY_MAX_CHARS,
    )
    publication_year = extract_year(find_xml_text(package_root, ".//{*}date"))
    has_cover = any(
        item.attrib.get("properties") == "cover-image" or item.attrib.get("id") == "cover"
        for item in package_root.findall(".//{*}manifest/{*}item")
    )
    return ExtractedMetadata(
        title=title,
        summary=summary,
        language=language,
        publication_year=publication_year,
        content_type="book",
        has_cover=has_cover,
        raw_metadata={"sourceFormat": "epub"},
    )


def extract_pdf_metadata(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedMetadata:
    try:
        content = file_path.source_path.read_bytes()
    except OSError as exc:
        logger.warning(
            "Failed to read PDF metadata relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedMetadata(content_type=infer_content_type(storage_root, file_path))

    title_match = re.search(rb"/Title\s*\((.*?)\)", content, re.DOTALL)
    subject_match = re.search(rb"/Subject\s*\((.*?)\)", content, re.DOTALL)
    creation_match = re.search(rb"/CreationDate\s*\((.*?)\)", content, re.DOTALL)
    return ExtractedMetadata(
        title=decode_pdf_string(title_match.group(1)) if title_match else None,
        summary=clamp_metadata_text(
            decode_pdf_string(subject_match.group(1)) if subject_match else None,
            max_chars=METADATA_SUMMARY_MAX_CHARS,
        ),
        publication_year=extract_year(
            decode_pdf_string(creation_match.group(1)) if creation_match else None
        ),
        content_type=infer_content_type(storage_root, file_path),
        raw_metadata={"sourceFormat": "pdf"},
    )


def extract_txt_metadata(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedMetadata:
    try:
        first_line = next(
            (
                line.strip()
                for line in read_text_file_with_detected_encoding(
                    file_path.source_path
                ).splitlines()
                if line.strip()
            ),
            None,
        )
    except OSError as exc:
        logger.warning(
            "Failed to read TXT metadata relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        first_line = None
    return ExtractedMetadata(
        title=first_line,
        content_type=infer_content_type(storage_root, file_path),
        raw_metadata={"sourceFormat": "txt"},
    )


def extract_fb2_text(file_path: DiscoveredFile) -> ExtractedText:
    return build_fb2_text_from_tree(parse_fb2_tree(file_path))


def build_fb2_text_from_tree(tree: ElementTree.ElementTree | None) -> ExtractedText:
    if tree is None:
        return ExtractedText(extraction_method="fb2-body")

    body_parts = []
    for element in tree.findall(".//{*}body//{*}p"):
        if element.text and element.text.strip():
            body_parts.append(element.text.strip())
    full_text = normalize_text("\n\n".join(body_parts))
    return ExtractedText(
        full_text=full_text or None,
        extraction_method="fb2-body",
    )


def extract_epub_text(file_path: DiscoveredFile) -> ExtractedText:
    try:
        with zipfile.ZipFile(file_path.source_path) as archive:
            html_entries = [
                name
                for name in archive.namelist()
                if name.lower().endswith((".xhtml", ".html", ".htm"))
            ]
            html_parts = [
                strip_markup(decode_text_bytes(archive.read(name))[0])
                for name in html_entries
            ]
    except (OSError, zipfile.BadZipFile) as exc:
        logger.warning(
            "Failed to extract EPUB text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="epub-html")

    full_text = normalize_text("\n\n".join(part for part in html_parts if part))
    return ExtractedText(
        full_text=full_text or None,
        extraction_method="epub-html",
    )


def extract_pdf_text(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedText:
    try:
        content = file_path.source_path.read_bytes()
    except OSError as exc:
        logger.warning(
            "Failed to read PDF text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="pdf-basic")

    strings = [decode_pdf_string(match) for match in re.findall(rb"\(([^\)]{5,})\)", content)]
    filtered = [text for text in strings if not text.startswith("D:")]
    full_text = normalize_text("\n".join(filtered))
    return ExtractedText(
        full_text=full_text or None,
        extraction_method="pdf-basic",
        language=None,
    )


def extract_txt_text(file_path: DiscoveredFile, storage_root: StorageRoot) -> ExtractedText:
    try:
        full_text = read_text_file_with_detected_encoding(file_path.source_path)
    except OSError as exc:
        logger.warning(
            "Failed to read TXT text relative_path=%s source_path=%s error=%s",
            file_path.relative_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return ExtractedText(extraction_method="txt-plain")
    normalized = normalize_text(full_text)
    return ExtractedText(
        full_text=normalized or None,
        extraction_method="txt-plain",
        language=None,
    )


def extract_text_on_demand(content_file: ContentFile) -> ExtractedText:
    """Extract full text from a content file on demand.

    Used by reader/semantic runtime services to materialize temporary text artifacts
    without persisting raw text in PostgreSQL.
    Returns an empty ExtractedText when the file is unavailable or unsupported.
    """
    from app.services import content_files as content_files_service

    download_target = content_files_service.resolve_download_target(content_file)
    if download_target is None:
        return ExtractedText()

    source_path = download_target.path
    extension = (content_file.extension or "").lower()
    archive_relative_path, archive_member_path = resolve_content_file_archive_reference(
        content_file
    )
    if download_target.kind == "archive-member" and download_target.member_path:
        archive_member_path = download_target.member_path

    stem_source = (
        archive_member_path
        if isinstance(archive_member_path, str)
        else content_file.file_name
    )
    discovered = DiscoveredFile(
        source_path=source_path,
        relative_path=content_file.relative_path,
        file_name=content_file.file_name,
        suffix=extension,
        stem=Path(stem_source).stem,
        archive_relative_path=(
            archive_relative_path if isinstance(archive_relative_path, str) else None
        ),
        archive_member_path=(
            archive_member_path if isinstance(archive_member_path, str) else None
        ),
    )
    if extension == ".fb2":
        return extract_fb2_text(discovered)
    if extension == ".epub":
        return extract_epub_text(discovered)
    if extension == ".pdf":
        return extract_pdf_text(discovered, None)  # type: ignore[arg-type]
    if extension == ".txt":
        return extract_txt_text(discovered, None)  # type: ignore[arg-type]
    return ExtractedText()


def normalize_text(value: str) -> str:
    collapsed = re.sub(r"\s+", " ", unescape(value or "")).strip()
    return collapsed


def strip_markup(value: str) -> str:
    without_tags = re.sub(r"<[^>]+>", " ", value)
    return normalize_text(without_tags)


def estimate_tokens(value: str) -> int:
    return max(1, len(value.split())) if value else 0


def build_ingest_summary_event_payload(content_file: ContentFile) -> dict[str, Any]:
    raw_metadata = (
        content_file.raw_metadata_json
        if isinstance(content_file.raw_metadata_json, dict)
        else {}
    )
    content_item = content_file.content_item
    return {
        "relative_path": content_file.relative_path,
        "media_format": content_file.media_format,
        "metadata": {
            "extracted": bool(raw_metadata.get("metadataExtracted")),
            "title": content_item.title,
            "language": content_item.language,
            "publication_year": content_item.publication_year,
        },
        "text": {
            "extracted": bool(raw_metadata.get("textExtracted")),
            "char_count": int(raw_metadata.get("charCount", 0) or 0),
        },
    }


def build_ingest_summary_event(content_file: ContentFile) -> IngestEvent:
    payload_json = build_ingest_summary_event_payload(content_file)
    status = (
        "completed"
        if payload_json["metadata"]["extracted"] and payload_json["text"]["extracted"]
        else "partial"
    )
    return IngestEvent(
        content_file_id=content_file.id,
        event_type="ingest_file",
        status=status,
        payload_json=payload_json,
    )


def normalize_encoding_name(value: str | None) -> str | None:
    if not value:
        return None

    normalized = value.strip().strip("\"'").replace("-", "_").casefold()
    return normalized or None


def expand_encoding_aliases(value: str | None) -> list[str]:
    normalized = normalize_encoding_name(value)
    if normalized is None:
        return []

    aliases = TEXT_ENCODING_ALIASES.get(normalized, (normalized,))
    unique_aliases: list[str] = []
    for alias in aliases:
        if alias not in unique_aliases:
            unique_aliases.append(alias)
    return unique_aliases


def extract_declared_encoding(raw_bytes: bytes) -> str | None:
    sample = raw_bytes[:2048]

    xml_match = XML_ENCODING_PATTERN.search(sample)
    if xml_match is not None:
        return normalize_encoding_name(xml_match.group(1).decode("ascii", errors="ignore"))

    html_match = HTML_META_CHARSET_PATTERN.search(sample)
    if html_match is not None:
        return normalize_encoding_name(html_match.group(1).decode("ascii", errors="ignore"))

    return None


def try_decode_bytes(raw_bytes: bytes, encoding: str | None) -> str | None:
    if encoding is None:
        return None

    try:
        codecs.lookup(encoding)
    except LookupError:
        return None

    try:
        return raw_bytes.decode(encoding)
    except UnicodeDecodeError:
        return None


def detect_text_encoding(raw_bytes: bytes, declared_encoding: str | None) -> str | None:
    isolated_encodings = list(
        dict.fromkeys([
            *expand_encoding_aliases(declared_encoding),
            *COMMON_TEXT_ENCODINGS,
        ])
    )
    match = from_bytes(
        raw_bytes,
        cp_isolation=isolated_encodings,
        preemptive_behaviour=True,
    ).best()
    if match is None:
        return None

    return normalize_encoding_name(match.encoding)


def decode_text_bytes(raw_bytes: bytes) -> tuple[str, str | None]:
    declared_encoding = extract_declared_encoding(raw_bytes)
    preferred_encodings = list(
        dict.fromkeys([
            *expand_encoding_aliases(declared_encoding),
            "utf_8_sig",
            "utf_8",
        ])
    )

    for encoding in preferred_encodings:
        decoded = try_decode_bytes(raw_bytes, encoding)
        if decoded is not None:
            return decoded, encoding

    detected_encoding = detect_text_encoding(raw_bytes, declared_encoding)
    detected_aliases = expand_encoding_aliases(detected_encoding)
    for encoding in detected_aliases:
        decoded = try_decode_bytes(raw_bytes, encoding)
        if decoded is not None:
            return decoded, encoding

    fallback_encodings = list(
        dict.fromkeys([
            *COMMON_TEXT_ENCODINGS,
            *expand_encoding_aliases(declared_encoding),
            *detected_aliases,
        ])
    )
    for encoding in fallback_encodings:
        decoded = try_decode_bytes(raw_bytes, encoding)
        if decoded is not None:
            return decoded, encoding

    return raw_bytes.decode("utf-8", errors="replace"), None


def strip_xml_declaration(value: str) -> str:
    return re.sub(r"^\ufeff?\s*<\?xml[^>]+\?>\s*", "", value, count=1)


def parse_xml_bytes(raw_bytes: bytes) -> ElementTree.ElementTree:
    try:
        root = ElementTree.fromstring(raw_bytes)
        return ElementTree.ElementTree(root)
    except ElementTree.ParseError:
        decoded_text, _ = decode_text_bytes(raw_bytes)
        sanitized_text = strip_xml_declaration(decoded_text)
        root = ElementTree.fromstring(sanitized_text)
        return ElementTree.ElementTree(root)


def read_text_file_with_detected_encoding(file_path: Path) -> str:
    raw_bytes = file_path.read_bytes()
    decoded_text, _ = decode_text_bytes(raw_bytes)
    return decoded_text


def parse_fb2_tree(file_path: DiscoveredFile) -> ElementTree.ElementTree | None:
    try:
        if file_path.archive_member_bytes is not None:
            return parse_xml_bytes(file_path.archive_member_bytes)
        if file_path.is_archive_member:
            with zipfile.ZipFile(file_path.source_path) as archive:
                content = archive.read(file_path.archive_member_path or "")
            return parse_xml_bytes(content)
        return parse_xml_bytes(file_path.source_path.read_bytes())
    except (ElementTree.ParseError, OSError, KeyError, zipfile.BadZipFile) as exc:
        logger.warning(
            (
                "Failed to parse FB2 relative_path=%s archive_member=%s "
                "source_path=%s error=%s"
            ),
            file_path.relative_path,
            file_path.archive_member_path,
            file_path.source_path,
            summarize_exception(exc),
        )
        return None


def find_xml_text(
    document: ElementTree.ElementTree | ElementTree.Element,
    query: str,
) -> str | None:
    if isinstance(document, ElementTree.ElementTree):
        element = document.find(query)
    else:
        element = document.find(query)
    if element is None or element.text is None:
        return None
    text = element.text.strip()
    return text or None


def extract_year(text: str | None) -> int | None:
    if not text:
        return None
    match = re.search(r"(19|20)\d{2}", text)
    return int(match.group(0)) if match else None


def extract_float(text: str | None) -> float | None:
    if not text:
        return None

    normalized = text.strip().replace(",", ".")
    if not normalized:
        return None

    try:
        return float(normalized)
    except ValueError:
        return None


def extract_fb2_people(
    tree: ElementTree.ElementTree,
    query: str,
    role: str,
) -> list[dict[str, str]]:
    people: list[dict[str, str]] = []
    for person_element in tree.findall(query):
        display_name = " ".join(
            part
            for part in [
                find_xml_text(person_element, "./{*}first-name"),
                find_xml_text(person_element, "./{*}middle-name"),
                find_xml_text(person_element, "./{*}last-name"),
            ]
            if part
        ).strip() or find_xml_text(person_element, "./{*}nickname")
        if display_name:
            people.append({"displayName": display_name, "role": role})
    return people


def dedupe_contributors(contributors: list[dict[str, str]]) -> list[dict[str, str]]:
    deduped: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for contributor in contributors:
        display_name = contributor.get("displayName", "").strip()
        role = contributor.get("role", "author").strip() or "author"
        key = (display_name.casefold(), role.casefold())
        if not display_name or key in seen:
            continue
        seen.add(key)
        deduped.append({"displayName": display_name, "role": role})
    return deduped


def extract_fb2_genres(tree: ElementTree.ElementTree) -> list[dict[str, str | None]]:
    genres: list[dict[str, str | None]] = []
    seen: set[tuple[str | None, str]] = set()
    for genre_element in tree.findall(".//{*}title-info/{*}genre"):
        label = normalize_text(
            " ".join(text.strip() for text in genre_element.itertext() if text and text.strip())
        )
        code = genre_element.attrib.get("match") or None
        key = (code.casefold() if isinstance(code, str) else None, label.casefold())
        if not label or key in seen:
            continue
        seen.add(key)
        genres.append({"code": code, "label": label})
    return genres


def extract_fb2_keywords(tree: ElementTree.ElementTree) -> list[str]:
    keywords_text = find_xml_text(tree, ".//{*}title-info/{*}keywords")
    if keywords_text is None:
        return []

    keywords: list[str] = []
    seen: set[str] = set()
    for raw_keyword in re.split(r"[,;\n]+", keywords_text):
        keyword = normalize_text(raw_keyword)
        folded = keyword.casefold()
        if not keyword or folded in seen:
            continue
        seen.add(folded)
        keywords.append(keyword)
    return keywords


def extract_fb2_identifiers(tree: ElementTree.ElementTree) -> list[dict[str, str]]:
    identifiers: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    isbn = find_xml_text(tree, ".//{*}publish-info/{*}isbn")
    if isbn:
        identifiers.append({"scheme": "isbn", "value": isbn})
        seen.add(("isbn", isbn.casefold()))

    for custom_info in tree.findall(".//{*}custom-info"):
        scheme = (custom_info.attrib.get("info-type") or "custom").strip() or "custom"
        value = normalize_text(
            " ".join(text.strip() for text in custom_info.itertext() if text and text.strip())
        )
        key = (scheme.casefold(), value.casefold())
        if not value or key in seen:
            continue
        seen.add(key)
        identifiers.append({"scheme": scheme, "value": value})

    return identifiers


def extract_fb2_document_info(tree: ElementTree.ElementTree) -> dict[str, Any]:
    document_info: dict[str, Any] = {}
    program_used = find_xml_text(tree, ".//{*}document-info/{*}program-used")
    if program_used:
        document_info["programUsed"] = program_used

    source_urls = [
        normalize_text(
            " ".join(text.strip() for text in element.itertext() if text and text.strip())
        )
        for element in tree.findall(".//{*}document-info/{*}src-url")
    ]
    source_urls = [value for value in source_urls if value]
    if source_urls:
        document_info["sourceUrls"] = source_urls

    document_id = find_xml_text(tree, ".//{*}document-info/{*}id")
    if document_id:
        document_info["documentId"] = document_id

    version = find_xml_text(tree, ".//{*}document-info/{*}version")
    if version:
        document_info["version"] = version

    return document_info


def build_searchable_labels(
    *,
    title: str | None,
    summary: str | None,
    annotation: str | None,
    description: str | None,
    raw_metadata: dict[str, Any],
) -> list[str]:
    labels: list[str] = []
    seen: set[str] = set()

    def append_label(value: Any) -> None:
        if not isinstance(value, str):
            return
        normalized = clamp_metadata_text(
            value,
            max_chars=SEARCHABLE_METADATA_LABEL_MAX_CHARS,
        )
        if not normalized:
            return
        folded = normalized.casefold()
        if folded in seen:
            return
        seen.add(folded)
        labels.append(normalized)

    append_label(title)
    append_label(summary)
    append_label(annotation)
    append_label(description)

    bibliographic = raw_metadata.get("bibliographic") if isinstance(raw_metadata, dict) else None
    if isinstance(bibliographic, dict):
        titles = bibliographic.get("titles")
        if isinstance(titles, dict):
            append_label(titles.get("original"))

        contributors = bibliographic.get("contributors")
        if isinstance(contributors, list):
            for contributor in contributors:
                if isinstance(contributor, dict):
                    append_label(contributor.get("displayName"))

        series = bibliographic.get("series")
        if isinstance(series, dict):
            append_label(series.get("name"))

        genres = bibliographic.get("genres")
        if isinstance(genres, list):
            for genre in genres:
                if isinstance(genre, dict):
                    append_label(genre.get("label"))
                    append_label(genre.get("code"))
                else:
                    append_label(genre)

        keywords = bibliographic.get("keywords")
        if isinstance(keywords, list):
            for keyword in keywords:
                append_label(keyword)

        languages = bibliographic.get("languages")
        if isinstance(languages, dict):
            append_label(languages.get("source"))

        append_label(bibliographic.get("publisher"))

        identifiers = bibliographic.get("identifiers")
        if isinstance(identifiers, list):
            for identifier in identifiers:
                if isinstance(identifier, dict):
                    append_label(identifier.get("scheme"))
                    append_label(identifier.get("value"))

    return labels


def build_searchable_metadata_text(
    *,
    title: str | None,
    summary: str | None,
    annotation: str | None,
    description: str | None,
    raw_metadata: dict[str, Any],
) -> str | None:
    labels = build_searchable_labels(
        title=title,
        summary=summary,
        annotation=annotation,
        description=description,
        raw_metadata=raw_metadata,
    )
    if not labels:
        return None
    return clamp_metadata_text(
        "\n".join(labels),
        max_chars=SEARCHABLE_METADATA_TEXT_MAX_CHARS,
    )


def decode_pdf_string(value: bytes) -> str:
    return value.decode("latin-1", errors="replace").replace("\\)", ")").replace("\\(", "(")
