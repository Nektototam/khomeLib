"""Archive traversal, fast-skip, and archive-reference resolution helpers."""

from __future__ import annotations

import logging
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterable

from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.services.ingestion._models import DiscoveredFile, IncrementalArchiveSkipResult
from app.services.ingestion.extractors import (
    ExtractedText,
    extract_epub_text,
    extract_fb2_text,
    extract_pdf_text,
    extract_txt_text,
    summarize_exception,
)

logger = logging.getLogger(__name__)

SUPPORTED_FORMATS = {".fb2", ".epub", ".pdf", ".txt"}
ARCHIVE_FORMATS = {".zip"}
ARCHIVE_SUPPORTED_FORMATS = {".fb2"}
ARCHIVE_MEMBER_DELIMITER = "::"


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
        (archive_relative_path if isinstance(archive_relative_path, str) else None),
        archive_member_path if isinstance(archive_member_path, str) else None,
    )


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


MAX_ARCHIVE_MEMBER_BYTES = 50 * 1024 * 1024  # 50 MiB cap for archive ingestion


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
                if member_info.file_size > MAX_ARCHIVE_MEMBER_BYTES:
                    logger.warning(
                        (
                            "Skipping oversized archive member during discovery "
                            "relative_path=%s member=%s size=%s"
                        ),
                        archive_relative_path,
                        member_path,
                        member_info.file_size,
                    )
                    continue
                if load_archive_member_bytes:
                    with archive.open(member_info, "r") as member_stream:
                        raw_bytes = member_stream.read(MAX_ARCHIVE_MEMBER_BYTES + 1)
                    if len(raw_bytes) > MAX_ARCHIVE_MEMBER_BYTES:
                        logger.warning(
                            (
                                "Skipping oversized uncompressed archive member "
                                "relative_path=%s member=%s"
                            ),
                            archive_relative_path,
                            member_path,
                        )
                        continue
                    archive_member_bytes = raw_bytes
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


def try_fast_skip_unchanged_archive(
    db: Session,
    *,
    storage_root: Any,
    root_path: Path,
    archive_path: Path,
) -> IncrementalArchiveSkipResult | None:
    from sqlalchemy import or_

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
