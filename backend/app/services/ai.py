from __future__ import annotations

from uuid import UUID, uuid4

from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.schemas.ai import AiChatResponse, AiSourceDto, LibraryChatRequest


class AiContentItemNotFoundError(Exception):
    """Raised when the requested content item does not exist."""



def _apply_filters(
    stmt: Select[tuple[ContentItem]],
    payload: LibraryChatRequest,
) -> Select[tuple[ContentItem]]:
    content_types = payload.filters.get("contentType", [])
    languages = payload.filters.get("language", [])
    if content_types:
        stmt = stmt.where(ContentItem.content_type.in_(content_types))
    if languages:
        stmt = stmt.where(ContentItem.language.in_(languages))
    return stmt



def _build_sources(items: list[ContentItem]) -> list[AiSourceDto]:
    sources: list[AiSourceDto] = []
    for item in items:
        snippet = item.summary or item.annotation or item.description or item.title
        sources.append(
            AiSourceDto(
                content_item_id=item.id,
                title=item.title,
                reason="Matched library filters and available catalog metadata",
                snippet=snippet,
                locator={"contentType": item.content_type},
            )
        )
    return sources



def _format_library_answer(message: str, items: list[ContentItem]) -> str:
    if not items:
        return (
            "Я не нашёл подходящих материалов в текущем каталоге по этому запросу. "
            "Попробуйте уточнить тему, язык или тип контента."
        )

    top_titles = ", ".join(item.title for item in items[:3])
    return (
        f"По запросу «{message}» я нашёл {len(items)} материал(а/ов). "
        f"Сначала стоит посмотреть: {top_titles}."
    )



def chat_over_library(db: Session, payload: LibraryChatRequest) -> AiChatResponse:
    stmt = select(ContentItem).where(ContentItem.is_deleted.is_(False))
    stmt = _apply_filters(stmt, payload)

    search_text = payload.message.strip()
    if search_text:
        lowered = f"%{search_text.lower()}%"
        stmt = stmt.where(
            or_(
                ContentItem.title.ilike(lowered),
                ContentItem.summary.ilike(lowered),
                ContentItem.annotation.ilike(lowered),
                ContentItem.description.ilike(lowered),
            )
        )

    stmt = stmt.order_by(ContentItem.has_text.desc(), ContentItem.title.asc()).limit(5)
    items = list(db.scalars(stmt))
    return AiChatResponse(
        session_id=payload.session_id or uuid4(),
        message_id=uuid4(),
        content=_format_library_answer(payload.message, items),
        sources=_build_sources(items),
    )



def chat_over_content_item(
    db: Session,
    content_item_id: UUID,
    payload: LibraryChatRequest,
) -> AiChatResponse:
    stmt = select(ContentItem).where(
        ContentItem.id == content_item_id,
        ContentItem.is_deleted.is_(False),
    )
    item = db.scalar(stmt)
    if item is None:
        raise AiContentItemNotFoundError()

    summary = item.summary or item.annotation or item.description or "Описание пока не заполнено."
    content = (
        f"По материалу «{item.title}» могу опираться на каталог и имеющееся описание. "
        f"Запрос: «{payload.message}». Краткая база: {summary}"
    )
    return AiChatResponse(
        session_id=payload.session_id or uuid4(),
        message_id=uuid4(),
        content=content,
        sources=_build_sources([item]),
    )
