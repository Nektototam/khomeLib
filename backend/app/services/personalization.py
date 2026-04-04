from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.models.user_reader_state import UserReaderState
from app.schemas.personalization import AdminCapabilitiesDto, PersonalContextResponse, ReaderStateDto
from app.services import auth as auth_service


class ReaderStateTargetNotFoundError(Exception):
    pass


def _now() -> datetime:
    return datetime.now(UTC)


def _to_float(value: Decimal | float | int) -> float:
    return float(value)


def to_reader_state_dto(model: UserReaderState) -> ReaderStateDto:
    content_item = model.content_item
    return ReaderStateDto(
        content_item_id=model.content_item_id,
        content_item_title=content_item.title if content_item is not None else None,
        progress_percent=_to_float(model.progress_percent),
        current_locator=model.current_locator_json,
        first_opened_at=model.first_opened_at,
        last_opened_at=model.last_opened_at,
        completed_at=model.completed_at,
        open_count=model.open_count,
        view_preferences=model.view_preferences_json,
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

    continue_reading = [state for state in states if _to_float(state.progress_percent) < 100][:5]
    recently_opened = states[:10]

    return PersonalContextResponse(
        user=auth_service.to_user_summary(user),
        continue_reading=[to_reader_state_dto(item) for item in continue_reading],
        recently_opened=[to_reader_state_dto(item) for item in recently_opened],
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
        state.current_locator_json = current_locator
        state.progress_percent = progress_percent
        state.last_opened_at = now
        state.open_count += 1
        state.view_preferences_json = view_preferences
        if progress_percent >= 100 and state.completed_at is None:
            state.completed_at = now

    db.commit()
    db.refresh(state)
    return get_reader_state(db, user.id, content_item_id) or state
