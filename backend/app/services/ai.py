"""Legacy retrieval-backed chat helpers.

Product chat (spec 022) lives in `app.services.conversational.chat_service`.
These helpers remain for Lyceum / catalog AI panel and smoke tests; do not
grow a second conversational stack here.
"""

from __future__ import annotations

import json
import logging
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import UUID, uuid4

from sqlalchemy import Select, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.schemas.ai import AiChatResponse, AiSourceDto, LibraryChatRequest
from app.schemas.search import SemanticSearchRequest
from app.services import semantic

logger = logging.getLogger(__name__)
JSON_CONTENT_TYPE = "application/json"


class AiContentItemNotFoundError(Exception):
    """Raised when the requested content item does not exist."""


class AiChatProviderError(Exception):
    """Raised when the configured chat provider cannot generate a response."""


def _get_grounded_system_prompt() -> str:
    return (
        "Ты — Ликей, помощник глубокого чтения в приложении Аристотель. "
        "Отвечай по-русски, кратко и предметно. "
        "Используй только предоставленный контекст. "
        "Не выдумывай факты и не ссылайся на внешние знания. "
        "Если контекста недостаточно, "
        "скажи об этом прямо."
    )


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
        snippet = (
            item.summary or item.annotation or item.description or item.title
        )
        sources.append(
            AiSourceDto(
                content_item_id=item.id,
                title=item.title,
                reason=(
                    "Matched library filters and available catalog metadata"
                ),
                snippet=snippet,
                locator={"contentType": item.content_type},
            )
        )
    return sources


def _build_retrieval_sources(
    results,
) -> list[AiSourceDto]:
    return [
        AiSourceDto(
            content_item_id=result.content_item_id,
            title=result.title,
            source_file_id=result.source_file_id,
            semantic_score=result.semantic_score,
            reason=result.reason,
            snippet=result.snippet,
            locator=result.locator,
        )
        for result in results
    ]


def _format_sources_for_prompt(sources: list[AiSourceDto]) -> str:
    lines: list[str] = []
    for index, source in enumerate(sources, start=1):
        snippet = (source.snippet or "").strip()
        score = (
            f"; semantic_score={source.semantic_score:.4f}"
            if source.semantic_score
            else ""
        )
        lines.append(
            f"{index}. {source.title} — {source.reason}{score}\n"
            f"Фрагмент: {snippet or 'Фрагмент недоступен.'}"
        )
    return "\n\n".join(lines)


def _resolve_ollama_keep_alive(value: str) -> int | str:
    normalized = value.strip()
    if normalized in {"-1", "0"}:
        return int(normalized)
    return normalized


def _build_openrouter_headers() -> dict[str, str]:
    settings = get_settings()
    api_key = settings.openrouter_api_key.strip()
    if not api_key:
        raise AiChatProviderError(
            "OpenRouter API key is not configured. "
            "Set KHOMELIB_OPENROUTER_API_KEY."
        )

    headers = {
        "Accept": JSON_CONTENT_TYPE,
        "Authorization": f"Bearer {api_key}",
        "Content-Type": JSON_CONTENT_TYPE,
    }
    if settings.openrouter_site_url.strip():
        headers["HTTP-Referer"] = settings.openrouter_site_url.strip()
    if settings.openrouter_site_name.strip():
        headers["X-OpenRouter-Title"] = settings.openrouter_site_name.strip()
    return headers


def _build_openrouter_reasoning_payload() -> dict[str, object] | None:
    settings = get_settings()
    reasoning_effort = settings.ai_chat_reasoning_effort
    reasoning_max_tokens = settings.ai_chat_reasoning_max_tokens
    reasoning_enabled = reasoning_effort != "none" or reasoning_max_tokens > 0
    if not reasoning_enabled:
        return None

    payload: dict[str, object] = {
        "enabled": True,
        "exclude": True,
    }
    if reasoning_effort != "none":
        payload["effort"] = reasoning_effort
    if reasoning_max_tokens > 0:
        payload["max_tokens"] = reasoning_max_tokens
    return payload


def _extract_openai_compatible_content(message: object) -> str:
    if isinstance(message, str):
        return message.strip()
    if not isinstance(message, dict):
        return ""

    content = message.get("content")
    if isinstance(content, str):
        return content.strip()
    if not isinstance(content, list):
        return ""

    chunks: list[str] = []
    for chunk in content:
        if isinstance(chunk, str):
            chunks.append(chunk)
            continue
        if not isinstance(chunk, dict):
            continue
        if chunk.get("type") == "text" and isinstance(chunk.get("text"), str):
            chunks.append(chunk["text"])
    return "".join(chunks).strip()


def _chat_with_ollama(*, system_prompt: str, user_prompt: str) -> str:
    settings = get_settings()
    endpoint = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    payload = json.dumps(
        {
            "model": settings.ai_chat_model,
            "stream": True,
            "think": False,
            "keep_alive": _resolve_ollama_keep_alive(
                settings.ai_chat_keep_alive
            ),
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "options": {
                "temperature": settings.ai_chat_temperature,
                "num_predict": settings.ai_chat_max_output_tokens,
            },
        }
    ).encode("utf-8")
    request = Request(
        endpoint,
        data=payload,
        headers={
            "Accept": JSON_CONTENT_TYPE,
            "Content-Type": JSON_CONTENT_TYPE,
        },
        method="POST",
    )

    try:
        with urlopen(
            request,
            timeout=settings.ai_chat_timeout_seconds,
        ) as response:
            chunks: list[str] = []
            for raw_line in response:
                line = raw_line.decode("utf-8").strip()
                if not line:
                    continue
                body = json.loads(line)
                message = body.get("message")
                content_chunk = (
                    message.get("content")
                    if isinstance(message, dict)
                    else None
                )
                if isinstance(content_chunk, str) and content_chunk:
                    chunks.append(content_chunk)
                if body.get("done") is True:
                    break
    except (TimeoutError, URLError, ValueError) as exc:
        raise AiChatProviderError(str(exc)) from exc

    content = "".join(chunks).strip()
    if not content:
        raise AiChatProviderError("Ollama returned an unexpected chat payload")
    return content


def _chat_with_openrouter(*, system_prompt: str, user_prompt: str) -> str:
    settings = get_settings()
    endpoint = f"{settings.openrouter_base_url.rstrip('/')}/chat/completions"
    body: dict[str, object] = {
        "model": settings.ai_chat_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": settings.ai_chat_temperature,
        "max_tokens": settings.ai_chat_max_output_tokens,
    }
    reasoning_payload = _build_openrouter_reasoning_payload()
    if reasoning_payload is not None:
        body["reasoning"] = reasoning_payload

    request = Request(
        endpoint,
        data=json.dumps(body).encode("utf-8"),
        headers=_build_openrouter_headers(),
        method="POST",
    )

    try:
        with urlopen(
            request,
            timeout=settings.ai_chat_timeout_seconds,
        ) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        details = exc.read().decode("utf-8", errors="replace")
        raise AiChatProviderError(details or str(exc)) from exc
    except (OSError, ValueError) as exc:
        raise AiChatProviderError(str(exc)) from exc

    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        raise AiChatProviderError(
            "OpenRouter returned an unexpected chat payload"
        )

    first_choice = choices[0]
    if not isinstance(first_choice, dict):
        raise AiChatProviderError(
            "OpenRouter returned an unexpected chat payload"
        )
    content = _extract_openai_compatible_content(first_choice.get("message"))
    if not content:
        raise AiChatProviderError(
            "OpenRouter returned an empty chat response"
        )
    return content


def _warmup_ollama_chat_model() -> None:
    settings = get_settings()
    endpoint = f"{settings.ollama_base_url.rstrip('/')}/api/chat"
    payload = json.dumps(
        {
            "model": settings.ai_chat_model,
            "stream": False,
            "keep_alive": _resolve_ollama_keep_alive(
                settings.ai_chat_keep_alive
            ),
        }
    ).encode("utf-8")
    request = Request(
        endpoint,
        data=payload,
        headers={
            "Accept": JSON_CONTENT_TYPE,
            "Content-Type": JSON_CONTENT_TYPE,
        },
        method="POST",
    )

    try:
        with urlopen(
            request,
            timeout=settings.ai_chat_warmup_timeout_seconds,
        ) as response:
            response.read()
    except (TimeoutError, URLError, ValueError) as exc:
        raise AiChatProviderError(str(exc)) from exc


def warmup_chat_provider() -> bool:
    settings = get_settings()
    if settings.ai_chat_provider != "ollama":
        return False
    if not settings.ai_chat_warmup_enabled:
        return False

    logger.info(
        "Warming up Ollama chat model '%s' with keep_alive=%s",
        settings.ai_chat_model,
        settings.ai_chat_keep_alive,
    )
    try:
        _warmup_ollama_chat_model()
    except AiChatProviderError as exc:
        logger.warning(
            "Ollama chat warmup failed for model '%s': %s",
            settings.ai_chat_model,
            exc,
        )
        return False

    logger.info(
        "Ollama chat warmup completed for model '%s'",
        settings.ai_chat_model,
    )
    return True


def _maybe_generate_grounded_answer(
    *,
    scope_label: str,
    message: str,
    sources: list[AiSourceDto],
    fallback_content: str,
) -> str:
    settings = get_settings()
    if settings.ai_chat_provider == "template" or not sources:
        return fallback_content

    system_prompt = _get_grounded_system_prompt()
    user_prompt = (
        f"Режим: {scope_label}.\n"
        f"Запрос пользователя: {message}\n\n"
        "Доступный контекст:\n"
        f"{_format_sources_for_prompt(sources)}\n\n"
        "Сформулируй полезный ответ, опираясь только на этот контекст. "
        "Если уместно, упомяни 1-3 самых релевантных источника по названиям."
    )

    try:
        if settings.ai_chat_provider == "ollama":
            return _chat_with_ollama(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
            )
        if settings.ai_chat_provider == "openrouter":
            return _chat_with_openrouter(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
            )
        return fallback_content
    except AiChatProviderError as exc:
        logger.warning(
            "Falling back to template AI response because %s chat failed: %s",
            settings.ai_chat_provider,
            exc,
        )
        return fallback_content


def _format_library_answer(message: str, items: list[ContentItem]) -> str:
    if not items:
        return (
            "Я не нашёл подходящих материалов "
            "в текущем каталоге по этому запросу. "
            "Попробуйте уточнить тему, язык или тип контента."
        )

    top_titles = ", ".join(item.title for item in items[:3])
    return (
        f"По запросу «{message}» я нашёл {len(items)} материал(а/ов). "
        f"Сначала стоит посмотреть: {top_titles}."
    )


def chat_over_library(
    db: Session,
    payload: LibraryChatRequest,
) -> AiChatResponse:
    session_id = payload.session_id or uuid4()
    try:
        semantic_results = semantic.semantic_search(
            db,
            SemanticSearchRequest(
                query=payload.message,
                filters=payload.filters,
                limit=3,
            ),
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.warning(
            "Semantic search failed for library chat; "
            "falling back to metadata lookup: %s",
            exc,
        )
        semantic_results = None

    if semantic_results and semantic_results.items:
        top_titles = ", ".join(
            item.title for item in semantic_results.items[:3]
        )
        sources = _build_retrieval_sources(semantic_results.items)
        fallback_content = (
            f"По запросу «{payload.message}» "
            "я нашёл смыслово близкие материалы. "
            f"Сначала стоит посмотреть: {top_titles}."
        )
        return AiChatResponse(
            session_id=session_id,
            message_id=uuid4(),
            content=_maybe_generate_grounded_answer(
                scope_label="библиотека",
                message=payload.message,
                sources=sources,
                fallback_content=fallback_content,
            ),
            sources=sources,
        )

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

    stmt = stmt.order_by(
        ContentItem.has_text.desc(),
        ContentItem.title.asc(),
    ).limit(5)
    items = list(db.scalars(stmt))
    sources = _build_sources(items)
    fallback_content = _format_library_answer(payload.message, items)
    return AiChatResponse(
        session_id=session_id,
        message_id=uuid4(),
        content=_maybe_generate_grounded_answer(
            scope_label="библиотека",
            message=payload.message,
            sources=sources,
            fallback_content=fallback_content,
        ),
        sources=sources,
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

    summary = (
        item.summary
        or item.annotation
        or item.description
        or "Описание пока не заполнено."
    )
    fallback_content = (
        f"По материалу «{item.title}» могу опираться "
        "на каталог и имеющееся описание. "
        f"Запрос: «{payload.message}». Краткая база: {summary}"
    )
    sources = _build_sources([item])
    return AiChatResponse(
        session_id=payload.session_id or uuid4(),
        message_id=uuid4(),
        content=_maybe_generate_grounded_answer(
            scope_label=f"материал {item.title}",
            message=payload.message,
            sources=sources,
            fallback_content=fallback_content,
        ),
        sources=sources,
    )
