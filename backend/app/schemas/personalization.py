from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.auth import UserSummary


class ReaderStateDto(BaseModel):
    content_item_id: UUID
    content_item_title: str | None = None
    progress_percent: float
    current_locator: dict[str, Any] = Field(default_factory=dict)
    first_opened_at: datetime | None = None
    last_opened_at: datetime | None = None
    completed_at: datetime | None = None
    open_count: int = 0
    view_preferences: dict[str, Any] = Field(default_factory=dict)


class PersonalCopyDto(BaseModel):
    content_item_id: UUID
    source_file_id: UUID | None = None
    storage_scope: str = "user-library"
    status: str
    char_count: int = 0
    prepared_segment_count: int = 0
    stored_at: datetime | None = None
    last_accessed_at: datetime | None = None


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
