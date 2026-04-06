from __future__ import annotations

import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem

ARCHIVE_MEMBER_DELIMITER = "::"
DOWNLOAD_CHUNK_SIZE = 64 * 1024


@dataclass(slots=True)
class DownloadTarget:
    kind: str
    path: Path
    member_path: str | None = None
    file_size_bytes: int | None = None


def get_content_file(db: Session, content_file_id: UUID) -> ContentFile | None:
    stmt = (
        select(ContentFile)
        .where(ContentFile.id == content_file_id)
        .options(joinedload(ContentFile.storage_root))
    )
    return db.scalar(stmt)


def resolve_download_path(content_file: ContentFile) -> Path | None:
    if not content_file.is_available:
        return None

    candidates: list[Path] = []
    if content_file.absolute_path_cache:
        candidates.append(Path(content_file.absolute_path_cache))

    if content_file.storage_root is not None:
        candidates.append(Path(content_file.storage_root.root_path) / content_file.relative_path)

    for candidate in candidates:
        if candidate.exists() and candidate.is_file():
            return candidate

    return None


def _resolve_archive_member_reference(content_file: ContentFile) -> tuple[Path, str] | None:
    raw_metadata = (
        content_file.raw_metadata_json
        if isinstance(content_file.raw_metadata_json, dict)
        else {}
    )
    archive_relative_path = raw_metadata.get("archivePath")
    archive_member_path = raw_metadata.get("archiveMemberPath")

    if not isinstance(archive_relative_path, str) or not archive_relative_path:
        if ARCHIVE_MEMBER_DELIMITER in content_file.relative_path:
            archive_relative_path, _ = content_file.relative_path.split(
                ARCHIVE_MEMBER_DELIMITER,
                maxsplit=1,
            )
        else:
            archive_relative_path = None

    if not isinstance(archive_member_path, str) or not archive_member_path:
        if ARCHIVE_MEMBER_DELIMITER in content_file.relative_path:
            _, archive_member_path = content_file.relative_path.split(
                ARCHIVE_MEMBER_DELIMITER,
                maxsplit=1,
            )
        else:
            archive_member_path = None

    if archive_relative_path is None or archive_member_path is None:
        return None

    candidates: list[Path] = []
    if content_file.absolute_path_cache:
        candidates.append(Path(content_file.absolute_path_cache))

    if content_file.storage_root is not None:
        candidates.append(Path(content_file.storage_root.root_path) / archive_relative_path)

    for candidate in candidates:
        if candidate.exists() and candidate.is_file():
            return candidate, archive_member_path

    return None


def is_download_available(content_file: ContentFile) -> bool:
    if resolve_download_path(content_file) is not None:
        return True
    return _resolve_archive_member_reference(content_file) is not None


def resolve_download_target(content_file: ContentFile) -> DownloadTarget | None:
    download_path = resolve_download_path(content_file)
    if download_path is not None:
        return DownloadTarget(
            kind="file",
            path=download_path,
            file_size_bytes=download_path.stat().st_size,
        )

    archive_reference = _resolve_archive_member_reference(content_file)
    if archive_reference is None:
        return None

    archive_path, archive_member_path = archive_reference
    try:
        with zipfile.ZipFile(archive_path) as archive:
            member_info = archive.getinfo(archive_member_path)
    except (KeyError, OSError, zipfile.BadZipFile):
        return None

    return DownloadTarget(
        kind="archive-member",
        path=archive_path,
        member_path=archive_member_path,
        file_size_bytes=member_info.file_size,
    )


def iter_archive_member_bytes(
    archive_path: Path,
    archive_member_path: str,
    *,
    chunk_size: int = DOWNLOAD_CHUNK_SIZE,
) -> Iterator[bytes]:
    with zipfile.ZipFile(archive_path) as archive:
        with archive.open(archive_member_path, "r") as member_stream:
            while chunk := member_stream.read(chunk_size):
                yield chunk


def build_download_headers(
    file_name: str,
    *,
    file_size_bytes: int | None = None,
) -> dict[str, str]:
    try:
        file_name.encode("ascii")
    except UnicodeEncodeError:
        content_disposition = f"attachment; filename*=UTF-8''{quote(file_name)}"
    else:
        content_disposition = f'attachment; filename="{file_name}"'

    headers = {"Content-Disposition": content_disposition}
    if file_size_bytes is not None:
        headers["Content-Length"] = str(file_size_bytes)
    return headers


def get_primary_file(content_item: ContentItem) -> ContentFile | None:
    for content_file in content_item.content_files:
        if content_file.is_primary:
            return content_file
    for content_file in content_item.content_files:
        if content_file.is_available:
            return content_file
    if content_item.content_files:
        return content_item.content_files[0]
    return None