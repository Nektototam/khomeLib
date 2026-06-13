"""Schemas for personal notes and highlights (spec 022, A.2)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

NoteKind = Literal["note", "highlight"]


class CreateNoteRequest(BaseModel):
    """Create a personal note or highlight on a content item.

    Identity comes from the authenticated session (A.1); user_id is never
    accepted from the body.
    """

    content_item_id: UUID
    kind: NoteKind = "note"
    body: str = Field(min_length=1, max_length=4000)
    locator: dict[str, Any] | None = None
    source: str | None = Field(default=None, max_length=40)


class NoteDto(BaseModel):
    id: UUID
    content_item_id: UUID
    kind: NoteKind
    body: str
    locator: dict[str, Any] | None = None
    source: str | None = None
    created_at: datetime
    updated_at: datetime


class NoteListResponse(BaseModel):
    items: list[NoteDto] = Field(default_factory=list)
    total: int
    limit: int
    offset: int
