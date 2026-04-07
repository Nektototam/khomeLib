from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.auth import UserSummary


class ReaderStateDto(BaseModel):
    content_item_id: UUID
    content_item_title: str | None = None
    progress_percent: float
    current_locator: dict[str, Any] = Field(default_factory=dict)
    current_place_label: str | None = None
    current_place_hint: str | None = None
    has_meaningful_progress: bool = False
    first_opened_at: datetime | None = None
    last_opened_at: datetime | None = None
    completed_at: datetime | None = None
    open_count: int = 0
    view_preferences: dict[str, Any] = Field(default_factory=dict)


class PersonalCopyDto(BaseModel):
    content_item_id: UUID
    source_file_id: UUID | None = None
    storage_scope: str = "user-library"
    availability_status: str
    can_search_full_text: bool = False
    char_count: int = 0
    stored_at: datetime | None = None
    last_accessed_at: datetime | None = None


class PersonalFullTextSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=400)
    limit: int = Field(default=10, ge=1, le=50)
    offset: int = Field(default=0, ge=0)


class PersonalFullTextSearchHitDto(BaseModel):
    content_item_id: UUID
    content_item_title: str
    snippet: str
    match_count: int
    locator: dict[str, Any] = Field(default_factory=dict)
    storage_scope: str = "user-library"
    source: str = "personal-full-text"
    availability_status: str


class PersonalFullTextSearchResponse(BaseModel):
    query: str
    total: int
    limit: int
    offset: int
    search_scope: str = "personal-full-text"
    items: list[PersonalFullTextSearchHitDto] = Field(default_factory=list)


class SaveReaderStateRequest(BaseModel):
    current_locator: dict[str, Any] = Field(default_factory=dict)
    progress_percent: float = Field(ge=0, le=100)
    view_preferences: dict[str, Any] = Field(default_factory=dict)


class AdminCapabilitiesDto(BaseModel):
    can_access_admin: bool


class PersonalContextResponse(BaseModel):
    user: UserSummary
    continue_reading: list[ReaderStateDto] = Field(default_factory=list)
    recently_opened: list[ReaderStateDto] = Field(default_factory=list)
    admin_capabilities: AdminCapabilitiesDto | None = None


LyceumTrailMode = Literal["book", "passage"]


class LyceumTrailEntryDto(BaseModel):
    id: UUID
    mode: LyceumTrailMode
    content_item_id: UUID | None = None
    title: str | None = None
    fragment: str | None = None
    place_label: str | None = None
    place_hint: str | None = None
    question: str
    answer: str
    source_titles: list[str] = Field(default_factory=list)
    source_session_id: str | None = None
    source_message_id: str
    created_at: datetime
    saved_at: datetime | None = None


class LyceumTrailResponse(BaseModel):
    recent: list[LyceumTrailEntryDto] = Field(default_factory=list)
    saved: list[LyceumTrailEntryDto] = Field(default_factory=list)


class RecordLyceumTrailEntryRequest(BaseModel):
    mode: LyceumTrailMode
    content_item_id: UUID | None = None
    title: str | None = Field(default=None, max_length=500)
    fragment: str | None = Field(default=None, max_length=4000)
    place_label: str | None = Field(default=None, max_length=500)
    place_hint: str | None = Field(default=None, max_length=500)
    question: str = Field(min_length=1, max_length=4000)
    answer: str = Field(min_length=1, max_length=20000)
    source_titles: list[str] = Field(default_factory=list)
    source_session_id: str | None = Field(default=None, max_length=255)
    source_message_id: str = Field(min_length=1, max_length=255)
