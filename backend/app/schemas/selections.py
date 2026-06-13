"""Schemas for a user's saved selection / reading list (spec 022, A.2)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class AddSelectionRequest(BaseModel):
    """Save a content item to the user's selection.

    Identity comes from the authenticated session (A.1); user_id is never
    accepted from the body. Saving an already-saved item is idempotent.
    """

    content_item_id: UUID
    note: str | None = Field(default=None, max_length=4000)
    source: str | None = Field(default=None, max_length=40)


class SelectionItemDto(BaseModel):
    id: UUID
    content_item_id: UUID
    title: str | None = None
    note: str | None = None
    source: str | None = None
    created_at: datetime
    updated_at: datetime


class SelectionListResponse(BaseModel):
    items: list[SelectionItemDto] = Field(default_factory=list)
    total: int
    limit: int
    offset: int
