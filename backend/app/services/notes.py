"""User-scoped personal notes / highlights service (spec 022, A.2).

All operations filter by ``user_id`` (A.1). Notes feed the Level 0 personal
context used by the conversational companion.
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.models.user_note import UserNote
from app.schemas.notes import CreateNoteRequest, NoteDto, NoteListResponse

CONTENT_ITEM_NOT_FOUND_ERROR = "Content item not found."


class NoteTargetNotFoundError(Exception):
    """The content item the note targets does not exist."""


class NoteNotFoundError(Exception):
    """The note does not exist or is not owned by the user."""


def to_note_dto(note: UserNote) -> NoteDto:
    return NoteDto(
        id=note.id,
        content_item_id=note.content_item_id,
        kind=note.kind,  # type: ignore[arg-type]
        body=note.body,
        locator=note.locator,
        source=note.source,
        created_at=note.created_at,
        updated_at=note.updated_at,
    )


def create_note(
    db: Session,
    *,
    user: UserAccount,
    payload: CreateNoteRequest,
) -> UserNote:
    content_item = db.scalar(
        select(ContentItem).where(
            ContentItem.id == payload.content_item_id,
            ContentItem.is_deleted.is_(False),
        )
    )
    if content_item is None:
        raise NoteTargetNotFoundError(CONTENT_ITEM_NOT_FOUND_ERROR)

    note = UserNote(
        user_id=user.id,
        content_item_id=payload.content_item_id,
        kind=payload.kind,
        body=payload.body,
        locator=payload.locator,
        source=payload.source,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


def list_notes(
    db: Session,
    *,
    user_id: UUID,
    content_item_id: UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> NoteListResponse:
    filters = [UserNote.user_id == user_id]
    if content_item_id is not None:
        filters.append(UserNote.content_item_id == content_item_id)

    total = db.scalar(select(func.count()).select_from(UserNote).where(*filters)) or 0

    rows = db.scalars(
        select(UserNote)
        .where(*filters)
        .order_by(UserNote.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return NoteListResponse(
        items=[to_note_dto(n) for n in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def delete_note(db: Session, *, user_id: UUID, note_id: UUID) -> None:
    note = db.scalar(
        select(UserNote).where(
            UserNote.id == note_id,
            UserNote.user_id == user_id,
        )
    )
    if note is None:
        raise NoteNotFoundError("Note not found.")
    db.delete(note)
    db.commit()
