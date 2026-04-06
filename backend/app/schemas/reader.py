from __future__ import annotations

from datetime import datetime
from typing import Literal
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


class ReaderChapterDto(BaseModel):
    id: str
    title: str
    depth: int = 1


class ReaderPersonalCopyDto(BaseModel):
    storage_scope: Literal["user-library"] = "user-library"
    char_count: int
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
    chapters: list[ReaderChapterDto] = Field(default_factory=list)
    personal_copy: ReaderPersonalCopyDto | None = None
    status_message: str | None = None