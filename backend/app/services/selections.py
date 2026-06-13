"""User-scoped saved selection / reading list service (spec 022, A.2).

All operations filter by ``user_id`` (A.1). Saving an item is idempotent: a
content item appears at most once in a user's selection.
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.saved_selection import SavedSelection
from app.models.user_account import UserAccount
from app.schemas.selections import (
    AddSelectionRequest,
    SelectionItemDto,
    SelectionListResponse,
)

CONTENT_ITEM_NOT_FOUND_ERROR = "Content item not found."
SELECTION_NOT_FOUND_ERROR = "Selection item not found."


class SelectionTargetNotFoundError(Exception):
    """The content item the selection targets does not exist."""


class SelectionNotFoundError(Exception):
    """The selection item does not exist or is not owned by the user."""


def to_selection_dto(
    selection: SavedSelection,
    *,
    title: str | None = None,
) -> SelectionItemDto:
    return SelectionItemDto(
        id=selection.id,
        content_item_id=selection.content_item_id,
        title=title,
        note=selection.note,
        source=selection.source,
        created_at=selection.created_at,
        updated_at=selection.updated_at,
    )


def add_to_selection(
    db: Session,
    *,
    user: UserAccount,
    payload: AddSelectionRequest,
) -> SavedSelection:
    content_item = db.scalar(
        select(ContentItem).where(
            ContentItem.id == payload.content_item_id,
            ContentItem.is_deleted.is_(False),
        )
    )
    if content_item is None:
        raise SelectionTargetNotFoundError(CONTENT_ITEM_NOT_FOUND_ERROR)

    existing = db.scalar(
        select(SavedSelection).where(
            SavedSelection.user_id == user.id,
            SavedSelection.content_item_id == payload.content_item_id,
        )
    )
    if existing is not None:
        # Idempotent: keep the original save; do not duplicate or overwrite.
        return existing

    selection = SavedSelection(
        user_id=user.id,
        content_item_id=payload.content_item_id,
        note=payload.note,
        source=payload.source,
    )
    db.add(selection)
    db.commit()
    db.refresh(selection)
    return selection


def list_selection(
    db: Session,
    *,
    user_id: UUID,
    limit: int = 50,
    offset: int = 0,
) -> SelectionListResponse:
    total = (
        db.scalar(
            select(func.count())
            .select_from(SavedSelection)
            .where(SavedSelection.user_id == user_id)
        )
        or 0
    )

    rows = db.execute(
        select(SavedSelection, ContentItem.title)
        .join(ContentItem, ContentItem.id == SavedSelection.content_item_id)
        .where(SavedSelection.user_id == user_id)
        .order_by(SavedSelection.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return SelectionListResponse(
        items=[to_selection_dto(sel, title=title) for sel, title in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def remove_from_selection(db: Session, *, user_id: UUID, selection_id: UUID) -> None:
    selection = db.scalar(
        select(SavedSelection).where(
            SavedSelection.id == selection_id,
            SavedSelection.user_id == user_id,
        )
    )
    if selection is None:
        raise SelectionNotFoundError(SELECTION_NOT_FOUND_ERROR)
    db.delete(selection)
    db.commit()
