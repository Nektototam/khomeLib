from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

ReaderType = Literal[
    "fb2-html",
    "epub-html",
    "plain-text",
    "pdf-placeholder",
    "unavailable",
]
ReaderStatus = Literal["ready", "fallback", "pending", "unavailable"]


class ReaderContentDto(BaseModel):
    mime_type: Literal["text/plain", "text/html"] = "text/plain"
    text: str
    html: str | None = None
    char_count: int
    language: str | None = None
    extraction_method: str | None = None


class ReaderChunkPageDto(BaseModel):
    chunk_index: int
    section_label: str | None = None
    chunk_text: str
    char_start: int | None = None
    char_end: int | None = None


class ReaderLocatorSeedDto(BaseModel):
    chunk_index: int
    label: str | None = None
    char_start: int | None = None
    char_end: int | None = None
    locator: dict[str, Any] = Field(default_factory=dict)


class ReaderChapterDto(BaseModel):
    id: str
    title: str
    depth: int = 1
    locator_seed_index: int | None = None


class ReaderPersonalCopyDto(BaseModel):
    storage_scope: Literal["user-library"] = "user-library"
    char_count: int
    prepared_segment_count: int
    stored_at: datetime | None = None
    last_accessed_at: datetime | None = None
    deletion_supported: bool = True


class ReaderDescriptorDto(BaseModel):
    content_item_id: UUID
    title: str
    reader_type: ReaderType
    reader_status: ReaderStatus
    source_file_id: UUID | None = None
    source_format: str | None = None
    has_text: bool
    content_text_id: UUID | None = None
    content: ReaderContentDto | None = None
    chunks: list[ReaderChunkPageDto] = Field(default_factory=list)
    total_chunks: int = 0
    chunk_offset: int = 0
    chunk_limit: int = 20
    locator_seeds: list[ReaderLocatorSeedDto] = Field(default_factory=list)
    chapters: list[ReaderChapterDto] = Field(default_factory=list)
    personal_copy: ReaderPersonalCopyDto | None = None
    status_message: str | None = None