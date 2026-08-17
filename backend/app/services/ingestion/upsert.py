"""Upsert, reconciliation, and per-file processing helpers."""

from __future__ import annotations

import logging
import mimetypes
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.storage_root import StorageRoot
from app.services.ingestion._models import DiscoveredFile, ExtractedMetadata, ExtractedText
from app.services.ingestion.archive import (
    SUPPORTED_FORMATS,
    build_discovered_file_signature,
    resolve_content_file_archive_reference,
)
from app.services.ingestion.checkpoints import build_scan_checkpoint
from app.services.ingestion.extractors import (
    build_ingest_summary_event,
    build_searchable_metadata_text,
    estimate_tokens,
    extract_metadata_and_text,
    humanize_title,
    infer_content_type,
)
from app.services.ingestion.inpx import (
    InpxCatalog,
    build_metadata_from_inpx,
    existing_metadata_has_inpx,
)
from app.services.ingestion.progress import (
    mark_scan_job_heartbeat_persisted,
    maybe_log_scan_progress,
    maybe_persist_scan_job_heartbeat,
    maybe_persist_scan_job_progress,
)

logger = logging.getLogger(__name__)

MEDIA_FORMATS: dict[str, str] = {
    ".fb2": "fb2",
    ".epub": "epub",
    ".pdf": "pdf",
    ".txt": "txt",
}


def infer_extract_status(file_path: DiscoveredFile) -> str:
    return "indexed" if file_path.suffix.lower() in SUPPORTED_FORMATS else "unsupported"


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


def has_primary_file(db: Session, content_item_id: Any) -> bool:
    existing_primary = db.scalar(
        select(ContentFile.id).where(
            ContentFile.content_item_id == content_item_id,
            ContentFile.is_primary.is_(True),
        )
    )
    return existing_primary is not None


def upsert_discovered_file(
    db: Session,
    storage_root: StorageRoot,
    root_path: Path,
    file_path: DiscoveredFile,
    *,
    skip_unchanged: bool = False,
    inpx_catalog: InpxCatalog | None = None,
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

    inpx_record = inpx_catalog.lookup(file_path) if inpx_catalog is not None else None
    needs_inpx_enrichment = inpx_record is not None and not existing_metadata_has_inpx(
        existing_file.raw_metadata_json if existing_file is not None else None
    )
    if (
        skip_unchanged
        and existing_file is not None
        and not needs_inpx_enrichment
        and is_existing_content_file_unchanged(
            existing_file,
            file_path=file_path,
            current_file_size=current_file_size,
            current_file_mtime=current_file_mtime,
            current_signature=current_signature,
        )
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

    if inpx_record is not None:
        extracted_metadata = build_metadata_from_inpx(inpx_record)
        extracted_text = ExtractedText()
    else:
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


def process_discovered_file(
    db: Session,
    *,
    scan_job: Any,
    storage_root: StorageRoot,
    root_path: Path,
    file_path: DiscoveredFile,
    payload: Any,
    stats: dict[str, Any],
    storage_root_index: int,
    progress_log_state: dict[str, Any],
    progress_persist_state: dict[str, Any],
    heartbeat_state: dict[str, Any],
    inpx_catalog: InpxCatalog | None = None,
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
            inpx_catalog=inpx_catalog,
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
        if content_file.raw_metadata_json.get("catalogSource") == "inpx":
            stats["inpxMetadataHits"] = int(stats.get("inpxMetadataHits", 0)) + 1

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
