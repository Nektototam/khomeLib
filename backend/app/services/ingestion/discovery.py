"""Filesystem discovery helpers."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Iterable

from app.services.ingestion._models import DiscoveredFile
from app.services.ingestion.archive import (
    ARCHIVE_FORMATS,
    SUPPORTED_FORMATS,
    discover_archive_members,
)


def discover_supported_files(
    root_path: Path,
    *,
    max_files: int | None = None,
    max_archive_members_per_archive: int | None = None,
    load_archive_member_bytes: bool = False,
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
            load_archive_member_bytes=load_archive_member_bytes,
            stats=stats,
        ):
            discovered_files += 1
            yield discovered_file
