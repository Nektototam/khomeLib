"""Domain dataclasses shared across ingestion submodules.

This module is intentionally stdlib-only so it can be imported early
without pulling in SQLAlchemy or other heavy dependencies.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any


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
