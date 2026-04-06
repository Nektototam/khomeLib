from __future__ import annotations

import math
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.models.user_content_artifact import UserContentArtifact
from app.models.user_reader_state import UserReaderState
from app.schemas.personalization import (
    AdminCapabilitiesDto,
    PersonalContextResponse,
    PersonalCopyDto,
    PersonalFullTextSearchRequest,
    PersonalFullTextSearchResponse,
    ReaderStateDto,
)
from app.services import auth as auth_service
from app.services import content_items as content_items_service
from app.services import personal_content
from app.services import personal_search


class ReaderStateTargetNotFoundError(Exception):
    pass


def _now() -> datetime:
    return datetime.now(UTC)


def _to_float(value: Decimal | float | int) -> float:
    return float(value)


def _as_non_empty_string(value: Any) -> str | None:
    if not isinstance(value, str):
        return None

    normalized = value.strip()
    return normalized or None


def _as_finite_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None

    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None

    return numeric if math.isfinite(numeric) else None


def _extract_current_place_summary(
    current_locator: dict[str, Any],
    progress_percent: float,
) -> tuple[str | None, str | None]:
    navigation_label = _as_non_empty_string(
        current_locator.get("navigation_label")
    )
    navigation_hint = _as_non_empty_string(
        current_locator.get("navigation_hint")
    )
    anchor_id = _as_non_empty_string(current_locator.get("anchor_id"))
    chunk_offset = _as_finite_number(current_locator.get("chunk_offset"))
    chunk_limit = _as_finite_number(current_locator.get("chunk_limit"))

    if navigation_label or navigation_hint:
        return navigation_label, navigation_hint

    if anchor_id and progress_percent > 0:
        return "Последнее место", None

    if (
        chunk_offset is not None
        and chunk_limit is not None
        and chunk_limit > 0
        and chunk_offset >= 0
    ):
        page_number = int(chunk_offset // chunk_limit) + 1
        return f"Страница {page_number}", None

    if progress_percent > 0:
        return "Продолжить чтение", None

    return None, None


def _has_meaningful_reader_position(
    current_locator: dict[str, Any],
    progress_percent: float,
    view_preferences: dict[str, Any] | None = None,
) -> bool:
    navigation_label, navigation_hint = _extract_current_place_summary(
        current_locator,
        progress_percent,
    )
    if navigation_label is not None or navigation_hint is not None:
        return True

    paragraph_index = _as_finite_number(current_locator.get("paragraph_index"))
    char_offset = _as_finite_number(current_locator.get("char_offset"))
    if (paragraph_index is not None and paragraph_index > 0) or (
        char_offset is not None and char_offset > 0
    ):
        return True

    if progress_percent >= 100:
        return True

    saved_places = (view_preferences or {}).get("saved_places")
    return isinstance(saved_places, list) and len(saved_places) > 0


def _is_weak_default_reader_update(
    current_locator: dict[str, Any],
    progress_percent: float,
    view_preferences: dict[str, Any],
) -> bool:
    if progress_percent > 0:
        return False

    if _has_meaningful_reader_position(
        current_locator,
        progress_percent,
        view_preferences,
    ):
        return False

    anchor_id = _as_non_empty_string(current_locator.get("anchor_id"))
    chunk_offset = _as_finite_number(current_locator.get("chunk_offset"))
    chunk_limit = _as_finite_number(current_locator.get("chunk_limit"))

    return (
        _as_non_empty_string(current_locator.get("navigation_mode"))
        is not None
        or _as_non_empty_string(current_locator.get("reader_type")) is not None
        or anchor_id is not None
        or chunk_offset is not None
        or chunk_limit is not None
    )


def _should_preserve_existing_reader_state(
    state: UserReaderState,
    current_locator: dict[str, Any],
    progress_percent: float,
    view_preferences: dict[str, Any],
) -> bool:
    if not _is_weak_default_reader_update(
        current_locator,
        progress_percent,
        view_preferences,
    ):
        return False

    existing_progress = _to_float(state.progress_percent)
    return _has_meaningful_reader_position(
        state.current_locator_json,
        existing_progress,
        state.view_preferences_json,
    ) or state.completed_at is not None


def _merge_view_preferences(
    existing_view_preferences: dict[str, Any] | None,
    incoming_view_preferences: dict[str, Any] | None,
) -> dict[str, Any]:
    merged: dict[str, Any] = dict(existing_view_preferences or {})
    merged.update(incoming_view_preferences or {})
    return merged


def _apply_reader_state_update(
    state: UserReaderState,
    *,
    current_locator: dict[str, Any],
    progress_percent: float,
    view_preferences: dict[str, Any],
    now: datetime,
) -> None:
    state.current_locator_json = current_locator
    state.progress_percent = progress_percent
    state.view_preferences_json = _merge_view_preferences(
        state.view_preferences_json,
        view_preferences,
    )

    if progress_percent >= 100:
        if state.completed_at is None:
            state.completed_at = now
        return

    state.completed_at = None


def to_reader_state_dto(model: UserReaderState) -> ReaderStateDto:
    content_item = model.content_item
    progress_percent = _to_float(model.progress_percent)
    current_place_label, current_place_hint = _extract_current_place_summary(
        model.current_locator_json,
        progress_percent,
    )
    return ReaderStateDto(
        content_item_id=model.content_item_id,
        content_item_title=content_item.title if content_item is not None else None,
        progress_percent=progress_percent,
        current_locator=model.current_locator_json,
        current_place_label=current_place_label,
        current_place_hint=current_place_hint,
        has_meaningful_progress=_has_meaningful_reader_position(
            model.current_locator_json,
            progress_percent,
            model.view_preferences_json,
        ),
        first_opened_at=model.first_opened_at,
        last_opened_at=model.last_opened_at,
        completed_at=model.completed_at,
        open_count=model.open_count,
        view_preferences=model.view_preferences_json,
    )


def to_reader_state_dto_from_artifact(model: UserContentArtifact) -> ReaderStateDto:
    content_item = model.content_item
    opened_at = model.last_accessed_at or model.created_at
    return ReaderStateDto(
        content_item_id=model.content_item_id,
        content_item_title=content_item.title if content_item is not None else None,
        progress_percent=0,
        current_locator={},
        current_place_label=None,
        current_place_hint=None,
        has_meaningful_progress=False,
        first_opened_at=model.created_at,
        last_opened_at=opened_at,
        completed_at=None,
        open_count=1,
        view_preferences={
            "storage_scope": "user-library",
            "personal_copy_status": model.status,
        },
    )


def get_personal_context(db: Session, user: UserAccount) -> PersonalContextResponse:
    states = list(
        db.scalars(
            select(UserReaderState)
            .join(UserReaderState.content_item)
            .where(
                UserReaderState.user_id == user.id,
                ContentItem.is_deleted.is_(False),
            )
            .options(selectinload(UserReaderState.content_item))
            .order_by(UserReaderState.last_opened_at.desc())
        )
    )

    artifacts = list(
        db.scalars(
            select(UserContentArtifact)
            .join(UserContentArtifact.content_item)
            .where(
                UserContentArtifact.user_id == user.id,
                ContentItem.is_deleted.is_(False),
            )
            .options(selectinload(UserContentArtifact.content_item))
            .order_by(UserContentArtifact.last_accessed_at.desc())
        )
    )

    entries_by_content_item: dict[UUID, ReaderStateDto] = {
        state.content_item_id: to_reader_state_dto(state)
        for state in states
    }
    for artifact in artifacts:
        entries_by_content_item.setdefault(
            artifact.content_item_id,
            to_reader_state_dto_from_artifact(artifact),
        )

    entries = sorted(
        entries_by_content_item.values(),
        key=lambda item: item.last_opened_at or item.first_opened_at or datetime.min.replace(tzinfo=UTC),
        reverse=True,
    )

    continue_reading = [state for state in entries if _to_float(state.progress_percent) < 100][:5]
    recently_opened = entries[:10]

    return PersonalContextResponse(
        user=auth_service.to_user_summary(user),
        continue_reading=continue_reading,
        recently_opened=recently_opened,
        admin_capabilities=AdminCapabilitiesDto(can_access_admin=user.is_admin),
    )


def get_reader_state(
    db: Session,
    user_id: UUID,
    content_item_id: UUID,
) -> UserReaderState | None:
    return db.scalar(
        select(UserReaderState)
        .where(
            UserReaderState.user_id == user_id,
            UserReaderState.content_item_id == content_item_id,
        )
        .options(selectinload(UserReaderState.content_item))
    )


def save_reader_state(
    db: Session,
    *,
    user: UserAccount,
    content_item_id: UUID,
    current_locator: dict[str, Any],
    progress_percent: float,
    view_preferences: dict[str, Any],
) -> UserReaderState:
    content_item = db.scalar(
        select(ContentItem).where(
            ContentItem.id == content_item_id,
            ContentItem.is_deleted.is_(False),
        )
    )
    if content_item is None:
        raise ReaderStateTargetNotFoundError("Content item not found.")

    state = get_reader_state(db, user.id, content_item_id)
    now = _now()
    if state is None:
        state = UserReaderState(
            user_id=user.id,
            content_item_id=content_item_id,
            current_locator_json=current_locator,
            progress_percent=progress_percent,
            first_opened_at=now,
            last_opened_at=now,
            open_count=1,
            completed_at=now if progress_percent >= 100 else None,
            view_preferences_json=view_preferences,
        )
        db.add(state)
    else:
        state.last_opened_at = now
        state.open_count += 1

        if _should_preserve_existing_reader_state(
            state,
            current_locator,
            progress_percent,
            view_preferences,
        ):
            if state.completed_at is None and _to_float(state.progress_percent) >= 100:
                state.completed_at = now
        else:
            _apply_reader_state_update(
                state,
                current_locator=current_locator,
                progress_percent=progress_percent,
                view_preferences=view_preferences,
                now=now,
            )

    db.commit()
    db.refresh(state)
    return get_reader_state(db, user.id, content_item_id) or state


def get_personal_copy(
    db: Session,
    *,
    user_id: UUID,
    content_item_id: UUID,
) -> PersonalCopyDto | None:
    content_item = db.scalar(
        select(ContentItem)
        .where(ContentItem.id == content_item_id, ContentItem.is_deleted.is_(False))
        .options(selectinload(ContentItem.content_files))
    )
    if content_item is None:
        return None
    artifact = personal_content.get_personal_copy(db, user_id, content_item_id)
    source_file = content_items_service.get_primary_file(content_item)
    if artifact is None:
        return PersonalCopyDto(
            content_item_id=content_item_id,
            source_file_id=source_file.id if source_file is not None else None,
            storage_scope="user-library",
            availability_status="absent",
            can_search_full_text=False,
            char_count=0,
            stored_at=None,
            last_accessed_at=None,
        )

    if personal_content.is_personal_copy_stale(artifact, source_file):
        artifact.status = "stale"
        db.commit()
        db.refresh(artifact)

    dto = personal_content.to_personal_copy_dto(artifact)
    dto.can_search_full_text = (
        dto.availability_status == "ready" and dto.char_count > 0
    )
    return dto


def materialize_personal_copy(
    db: Session,
    *,
    user: UserAccount,
    content_item_id: UUID,
) -> PersonalCopyDto:
    content_item = db.scalar(
        select(ContentItem)
        .where(ContentItem.id == content_item_id, ContentItem.is_deleted.is_(False))
        .options(
            selectinload(ContentItem.content_files),
            selectinload(ContentItem.content_texts),
        )
    )
    if content_item is None:
        raise ReaderStateTargetNotFoundError("Content item not found.")

    source_file = content_items_service.get_primary_file(content_item)
    preferred_text = None
    if content_item.content_texts:
        preferred_text = next(
            (
                content_text
                for content_text in content_item.content_texts
                if source_file is not None and content_text.source_file_id == source_file.id
            ),
            content_item.content_texts[0],
        )

    artifact = personal_content.ensure_personal_copy(
        db,
        user=user,
        content_item=content_item,
        source_file=source_file,
        preferred_text=preferred_text,
    )
    if artifact is None:
        return PersonalCopyDto(
            content_item_id=content_item.id,
            source_file_id=source_file.id if source_file is not None else None,
            storage_scope="user-library",
            availability_status="error",
            can_search_full_text=False,
            char_count=0,
            stored_at=None,
            last_accessed_at=None,
        )

    dto = personal_content.to_personal_copy_dto(artifact)
    dto.can_search_full_text = (
        dto.availability_status == "ready" and dto.char_count > 0
    )
    return dto


def search_personal_full_text(
    db: Session,
    *,
    user: UserAccount,
    payload: PersonalFullTextSearchRequest,
) -> PersonalFullTextSearchResponse:
    return personal_search.search_personal_library(
        db,
        user=user,
        query=payload.query,
        limit=payload.limit,
        offset=payload.offset,
    )


def delete_personal_copy(
    db: Session,
    *,
    user_id: UUID,
    content_item_id: UUID,
) -> bool:
    return personal_content.delete_personal_copy(
        db,
        user_id=user_id,
        content_item_id=content_item_id,
    )
