from __future__ import annotations

import hashlib
import tempfile
import zipfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.storage_paths import storage_root_fs_path
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.services.ingestion import resolve_content_file_archive_reference

ARCHIVE_MEMBER_DELIMITER = "::"
DOWNLOAD_CHUNK_SIZE = 64 * 1024
MAX_ARCHIVE_MEMBER_BYTES = 100 * 1024 * 1024  # 100 MiB


def _is_within_root(candidate: Path, root: Path) -> bool:
    try:
        resolved_root = root.resolve(strict=False)
        resolved_candidate = candidate.resolve(strict=False)
        return resolved_candidate.is_relative_to(resolved_root)
    except (OSError, ValueError):
        return False


def _sanitize_download_name(file_name: str, fallback: str = "download") -> str:
    base_name = Path(file_name.replace("\\", "/")).name
    cleaned = (
        base_name.replace("\r", "")
        .replace("\n", "")
        .replace('"', "_")
        .replace(";", "_")
        .strip()
    )
    return cleaned or fallback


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

    root_path = (
        storage_root_fs_path(content_file.storage_root.root_path)
        if content_file.storage_root is not None
        else None
    )

    candidates: list[Path] = []
    if content_file.absolute_path_cache:
        candidates.append(Path(content_file.absolute_path_cache))

    if root_path is not None:
        candidates.append(root_path / content_file.relative_path)

    for candidate in candidates:
        if root_path is not None and not _is_within_root(candidate, root_path):
            continue
        try:
            if candidate.exists() and candidate.is_file():
                return candidate
        except OSError:
            # Network paths or removed drives can raise instead of returning False.
            continue

    return None


def _resolve_archive_member_reference(
    content_file: ContentFile,
) -> tuple[Path, str] | None:
    archive_relative_path, archive_member_path = resolve_content_file_archive_reference(
        content_file
    )

    if archive_relative_path is None or archive_member_path is None:
        return None

    root_path = (
        storage_root_fs_path(content_file.storage_root.root_path)
        if content_file.storage_root is not None
        else None
    )

    candidates: list[Path] = []
    if content_file.absolute_path_cache:
        candidates.append(Path(content_file.absolute_path_cache))

    if root_path is not None:
        candidates.append(root_path / archive_relative_path)

    for candidate in candidates:
        if root_path is not None and not _is_within_root(candidate, root_path):
            continue
        try:
            if candidate.exists() and candidate.is_file():
                return candidate, archive_member_path
        except OSError:
            continue

    return None


def is_download_available(content_file: ContentFile) -> bool:
    return resolve_download_target(content_file) is not None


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
    max_bytes: int = MAX_ARCHIVE_MEMBER_BYTES,
) -> Iterator[bytes]:
    with zipfile.ZipFile(archive_path) as archive:
        member_info = archive.getinfo(archive_member_path)
        if member_info.file_size > max_bytes:
            raise ValueError("Archive member exceeds maximum allowed uncompressed size.")
        total_read = 0
        with archive.open(archive_member_path, "r") as member_stream:
            while chunk := member_stream.read(chunk_size):
                total_read += len(chunk)
                if total_read > max_bytes:
                    raise ValueError(
                        "Archive member exceeds maximum allowed uncompressed size."
                    )
                yield chunk


def build_download_headers(
    file_name: str,
    *,
    file_size_bytes: int | None = None,
) -> dict[str, str]:
    safe_name = _sanitize_download_name(file_name)
    try:
        safe_name.encode("ascii")
    except UnicodeEncodeError:
        content_disposition = (
            f"attachment; filename*=UTF-8''{quote(safe_name)}"
        )
    else:
        content_disposition = f'attachment; filename="{safe_name}"'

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


def build_content_file_source_signature(content_file: ContentFile) -> str:
    preferred = content_file.content_signature or content_file.hash_sha256
    if preferred:
        return preferred

    parts = [
        content_file.relative_path,
        content_file.file_name,
        str(content_file.file_size_bytes),
    ]
    if content_file.file_mtime is not None:
        parts.append(content_file.file_mtime.isoformat())
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


@contextmanager
def materialize_download_source(content_file: ContentFile) -> Iterator[Path]:
    download_path = resolve_download_path(content_file)
    if download_path is not None:
        yield download_path
        return

    archive_reference = _resolve_archive_member_reference(content_file)
    if archive_reference is None:
        raise FileNotFoundError(
            "Content file source is not available for materialization."
        )

    archive_path, archive_member_path = archive_reference
    settings = get_settings()
    temp_root = (
        settings.resolved_runtime_data_dir
        / "tmp"
        / "export-materialization"
    )
    temp_root.mkdir(parents=True, exist_ok=True)

    member_name = _sanitize_download_name(
        archive_member_path, fallback=content_file.file_name or "source.bin"
    )
    with tempfile.TemporaryDirectory(
        prefix="khomelib-export-",
        dir=temp_root,
    ) as temp_dir:
        temp_root_path = Path(temp_dir).resolve(strict=False)
        materialized_path = (temp_root_path / member_name).resolve(strict=False)
        if not materialized_path.is_relative_to(temp_root_path):
            raise FileNotFoundError(
                "Archive-backed source path is outside temporary directory."
            )
        materialized_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with zipfile.ZipFile(archive_path) as archive:
                member_info = archive.getinfo(archive_member_path)
                if member_info.file_size > MAX_ARCHIVE_MEMBER_BYTES:
                    raise ValueError(
                        "Archive member exceeds maximum allowed uncompressed size."
                    )
                total_copied = 0
                with archive.open(archive_member_path, "r") as source_stream:
                    with materialized_path.open("wb") as target_stream:
                        while chunk := source_stream.read(DOWNLOAD_CHUNK_SIZE):
                            total_copied += len(chunk)
                            if total_copied > MAX_ARCHIVE_MEMBER_BYTES:
                                raise ValueError(
                                    "Archive member exceeds maximum allowed uncompressed size."
                                )
                            target_stream.write(chunk)
        except (KeyError, OSError, zipfile.BadZipFile) as exc:
            raise FileNotFoundError(
                "Archive-backed source could not be materialized for export."
            ) from exc

        yield materialized_path