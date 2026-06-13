from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.notes import CreateNoteRequest, NoteDto, NoteListResponse
from app.schemas.personalization import (
    LyceumTrailEntryDto,
    LyceumTrailResponse,
    PersonalContextResponse,
    PersonalCopyDto,
    PersonalFullTextSearchRequest,
    PersonalFullTextSearchResponse,
    ReaderStateDto,
    RecordLyceumTrailEntryRequest,
    SaveReaderStateRequest,
)
from app.services import notes as notes_service
from app.services import personalization as personalization_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]


@router.get("/context", response_model=PersonalContextResponse)
def get_personal_context(
    current_user: CurrentUser,
    db: DbSession,
) -> PersonalContextResponse:
    return personalization_service.get_personal_context(db, current_user)


@router.get("/lyceum-trail", response_model=LyceumTrailResponse)
def get_lyceum_trail(
    current_user: CurrentUser,
    db: DbSession,
) -> LyceumTrailResponse:
    return personalization_service.get_lyceum_trail(db, current_user)


@router.post("/lyceum-trail/entries", response_model=LyceumTrailEntryDto)
def post_lyceum_trail_entry(
    payload: RecordLyceumTrailEntryRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> LyceumTrailEntryDto:
    try:
        entry = personalization_service.record_lyceum_trail_entry(
            db,
            user=current_user,
            payload=payload,
        )
    except personalization_service.LyceumTrailTargetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return personalization_service.to_lyceum_trail_entry_dto(entry)


@router.put("/lyceum-trail/entries/{entry_id}/saved", response_model=LyceumTrailEntryDto)
def save_lyceum_trail_entry(
    entry_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> LyceumTrailEntryDto:
    try:
        entry = personalization_service.set_lyceum_trail_entry_saved(
            db,
            user_id=current_user.id,
            entry_id=entry_id,
            is_saved=True,
        )
    except personalization_service.LyceumTrailEntryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return personalization_service.to_lyceum_trail_entry_dto(entry)


@router.delete("/lyceum-trail/entries/{entry_id}/saved", status_code=status.HTTP_204_NO_CONTENT)
def unsave_lyceum_trail_entry(
    entry_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> Response:
    try:
        personalization_service.set_lyceum_trail_entry_saved(
            db,
            user_id=current_user.id,
            entry_id=entry_id,
            is_saved=False,
        )
    except personalization_service.LyceumTrailEntryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/content-items/{content_item_id}/reader-state", response_model=ReaderStateDto)
def get_reader_state(
    content_item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> ReaderStateDto:
    state = personalization_service.get_reader_state(db, current_user.id, content_item_id)
    if state is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reader state not found.")
    return personalization_service.to_reader_state_dto(state)


@router.put("/content-items/{content_item_id}/reader-state", response_model=ReaderStateDto)
def put_reader_state(
    content_item_id: UUID,
    payload: SaveReaderStateRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> ReaderStateDto:
    try:
        state = personalization_service.save_reader_state(
            db,
            user=current_user,
            content_item_id=content_item_id,
            current_locator=payload.current_locator,
            progress_percent=payload.progress_percent,
            view_preferences=payload.view_preferences,
        )
    except personalization_service.ReaderStateTargetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return personalization_service.to_reader_state_dto(state)


@router.get("/content-items/{content_item_id}/personal-copy", response_model=PersonalCopyDto)
def get_personal_copy(
    content_item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> PersonalCopyDto:
    artifact = personalization_service.get_personal_copy(
        db,
        user_id=current_user.id,
        content_item_id=content_item_id,
    )
    if artifact is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    return artifact


@router.post("/content-items/{content_item_id}/personal-copy", response_model=PersonalCopyDto)
def add_personal_copy(
    content_item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> PersonalCopyDto:
    try:
        return personalization_service.materialize_personal_copy(
            db,
            user=current_user,
            content_item_id=content_item_id,
        )
    except personalization_service.ReaderStateTargetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.delete(
    "/content-items/{content_item_id}/personal-copy",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_personal_copy(
    content_item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> Response:
    personalization_service.delete_personal_copy(
        db,
        user_id=current_user.id,
        content_item_id=content_item_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/search/full-text", response_model=PersonalFullTextSearchResponse)
def search_personal_full_text(
    payload: PersonalFullTextSearchRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> PersonalFullTextSearchResponse:
    return personalization_service.search_personal_full_text(
        db,
        user=current_user,
        payload=payload,
    )


@router.post("/notes", response_model=NoteDto, status_code=status.HTTP_201_CREATED)
def create_note(
    payload: CreateNoteRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> NoteDto:
    try:
        note = notes_service.create_note(db, user=current_user, payload=payload)
    except notes_service.NoteTargetNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return notes_service.to_note_dto(note)


@router.get("/notes", response_model=NoteListResponse)
def list_notes(
    current_user: CurrentUser,
    db: DbSession,
    content_item_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> NoteListResponse:
    return notes_service.list_notes(
        db,
        user_id=current_user.id,
        content_item_id=content_item_id,
        limit=limit,
        offset=offset,
    )


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(
    note_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> Response:
    try:
        notes_service.delete_note(db, user_id=current_user.id, note_id=note_id)
    except notes_service.NoteNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
