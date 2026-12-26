from __future__ import annotations

from typing import Annotated, NoReturn
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db import get_db
from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.schemas.common import build_error_detail
from app.schemas.tts import (
    TtsBookStatusDto,
    TtsChapterSyncDto,
    TtsConfigDto,
    TtsLocateRequest,
    TtsLocateResponseDto,
    TtsPlaybackStateDto,
    TtsPlaybackStateUpdateRequest,
    TtsPrepareChapterRequest,
    TtsPrepareChapterResponseDto,
)
from app.services import content_items as content_items_service
from app.services.tts import (
    TTSAudioNotReadyError,
    TTSChapterNotFoundError,
    TTSConfigError,
    TTSProviderError,
    TTSQuotaExceededError,
    tts_service,
)

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]


def _raise_tts_error(
    *,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> NoReturn:
    raise HTTPException(
        status_code=status_code,
        detail=build_error_detail(code, message, details=details),
    )


def _get_content_item_or_404(db: Session, item_id: UUID) -> ContentItem:
    item = content_items_service.get_content_item(db, item_id)
    if item is None:
        _raise_tts_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="content_item_not_found",
            message="Книга не найдена.",
            details={"content_item_id": str(item_id)},
        )
    return item


@router.get("/tts/config", response_model=TtsConfigDto)
async def get_tts_config(
    _current_user: CurrentUser,
    db: DbSession,
) -> TtsConfigDto:
    return await tts_service.get_tts_config(db)


@router.get("/content-items/{item_id}/tts/status", response_model=TtsBookStatusDto)
async def get_book_tts_status(
    item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
    voice_id: str | None = Query(default=None, max_length=128),
) -> TtsBookStatusDto:
    item = _get_content_item_or_404(db, item_id)
    return await tts_service.get_book_tts_status(
        db,
        user=current_user,
        content_item=item,
        voice_id=voice_id,
    )


@router.post(
    "/content-items/{item_id}/tts/chapters/{chapter_idx}/prepare",
    response_model=TtsPrepareChapterResponseDto,
)
async def prepare_tts_chapter(
    item_id: UUID,
    chapter_idx: int,
    payload: TtsPrepareChapterRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> TtsPrepareChapterResponseDto:
    item = _get_content_item_or_404(db, item_id)
    try:
        return await tts_service.prepare_chapter(
            db,
            user=current_user,
            content_item=item,
            chapter_idx=chapter_idx,
            voice_id=payload.voice_id,
            allow_over_quota=payload.allow_over_quota,
        )
    except TTSChapterNotFoundError as exc:
        _raise_tts_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="tts_chapter_not_found",
            message=str(exc),
            details={"chapter_idx": chapter_idx},
        )
    except TTSConfigError as exc:
        _raise_tts_error(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="tts_not_configured",
            message=str(exc),
        )
    except TTSQuotaExceededError as exc:
        _raise_tts_error(
            status_code=status.HTTP_409_CONFLICT,
            code="tts_quota_exceeded",
            message=str(exc),
            details={
                "chars_required": exc.chars_required,
                "chars_used": exc.chars_used,
                "chars_remaining": exc.chars_remaining,
                "monthly_limit": exc.monthly_limit,
                "estimated_cost_usd": exc.estimated_cost_usd,
            },
        )
    except TTSProviderError as exc:
        _raise_tts_error(
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="tts_provider_error",
            message=str(exc),
        )


@router.get("/content-items/{item_id}/tts/chapters/{chapter_idx}/audio")
def get_tts_chapter_audio(
    item_id: UUID,
    chapter_idx: int,
    current_user: CurrentUser,
    db: DbSession,
    voice_id: str | None = Query(default=None, max_length=128),
) -> FileResponse:
    item = _get_content_item_or_404(db, item_id)
    try:
        audio_path = tts_service.resolve_chapter_audio_path(
            db,
            user=current_user,
            content_item=item,
            chapter_idx=chapter_idx,
            voice_id=voice_id,
        )
    except TTSAudioNotReadyError as exc:
        _raise_tts_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="tts_audio_not_ready",
            message=str(exc),
            details={"chapter_idx": chapter_idx},
        )
    return FileResponse(
        path=audio_path,
        media_type="audio/mp4",
        headers={"Cache-Control": "private, max-age=86400"},
    )


@router.get(
    "/content-items/{item_id}/tts/chapters/{chapter_idx}/sync",
    response_model=TtsChapterSyncDto,
)
def get_tts_chapter_sync(
    item_id: UUID,
    chapter_idx: int,
    current_user: CurrentUser,
    db: DbSession,
    voice_id: str | None = Query(default=None, max_length=128),
) -> TtsChapterSyncDto:
    item = _get_content_item_or_404(db, item_id)
    try:
        return tts_service.read_chapter_sync(
            db,
            user=current_user,
            content_item=item,
            chapter_idx=chapter_idx,
            voice_id=voice_id,
        )
    except TTSAudioNotReadyError as exc:
        _raise_tts_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="tts_sync_not_ready",
            message=str(exc),
            details={"chapter_idx": chapter_idx},
        )


@router.post("/content-items/{item_id}/tts/locate", response_model=TtsLocateResponseDto)
def locate_tts_position(
    item_id: UUID,
    payload: TtsLocateRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> TtsLocateResponseDto:
    item = _get_content_item_or_404(db, item_id)
    return tts_service.locate_reading_position(
        db,
        user=current_user,
        content_item=item,
        payload=payload,
    )


@router.put("/content-items/{item_id}/tts/state", response_model=TtsPlaybackStateDto)
def save_tts_playback_state(
    item_id: UUID,
    payload: TtsPlaybackStateUpdateRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> TtsPlaybackStateDto:
    item = _get_content_item_or_404(db, item_id)
    return tts_service.upsert_playback_state(
        db,
        user=current_user,
        content_item=item,
        payload=payload,
    )


@router.delete("/content-items/{item_id}/tts", status_code=status.HTTP_204_NO_CONTENT)
def delete_tts_cache(
    item_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> Response:
    item = _get_content_item_or_404(db, item_id)
    tts_service.delete_book_tts_cache(
        db,
        user=current_user,
        content_item=item,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
