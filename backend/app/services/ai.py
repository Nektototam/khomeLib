"""Legacy retrieval-backed chat helpers.

Product chat (spec 022) lives in `app.services.conversational.chat_service`.
These helpers remain for Lyceum / catalog AI panel and smoke tests; do not
grow a second conversational stack here.
"""

from __future__ import annotations

import logging
import time
from uuid import UUID, uuid4

from sqlalchemy import Select, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.schemas.ai import AiChatResponse, AiSourceDto, LibraryChatRequest
from app.schemas.search import SemanticSearchRequest
from app.services import semantic
from app.services.conversational.llm_client import normalize_gemini_model_name
from app.services.llm_usage_reporter import (
    LLMUsageEvent,
    calculate_cost_usd,
    report_llm_usage_sync,
)

logger = logging.getLogger(__name__)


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


def _extract_gemini_visible_text(response: object) -> str:
    candidates = getattr(response, "candidates", None) or []
    if candidates:
        content = getattr(candidates[0], "content", None)
        parts = getattr(content, "parts", None) or []
        chunks = [
            part.text
            for part in parts
            if getattr(part, "text", None) and not getattr(part, "thought", False)
        ]
        if chunks:
            return "".join(chunks).strip()
    text = getattr(response, "text", None)
    return text.strip() if isinstance(text, str) else ""


def _chat_with_gemini(*, system_prompt: str, user_prompt: str) -> str:
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    if not api_key:
        raise AiChatProviderError(
            "Gemini API key is not configured. Set KHOMELIB_GEMINI_API_KEY."
        )

    from google import genai
    from google.genai import types

    http_opts_kwargs: dict[str, object] = {
        "timeout": int(max(5.0, float(settings.ai_chat_timeout_seconds)) * 1000),
    }
    if settings.gemini_base_url.strip():
        http_opts_kwargs["base_url"] = settings.gemini_base_url.strip()

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(**http_opts_kwargs),
    )
    model_name = normalize_gemini_model_name(settings.ai_chat_model)
    started = time.perf_counter()
    try:
        is_lite = "lite" in model_name.lower()
        minimal_or_low = (
            types.ThinkingLevel.MINIMAL if is_lite else types.ThinkingLevel.LOW
        )
        config_kwargs: dict[str, object] = {
            "system_instruction": system_prompt,
            "temperature": settings.ai_chat_temperature,
            "max_output_tokens": settings.ai_chat_max_output_tokens,
        }
        if settings.ai_chat_reasoning_max_tokens > 0:
            config_kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_budget=settings.ai_chat_reasoning_max_tokens
            )
        else:
            effort = (settings.ai_chat_reasoning_effort or "low").lower()
            level_map = {
                "none": minimal_or_low,
                "minimal": minimal_or_low,
                "low": types.ThinkingLevel.LOW,
                "medium": types.ThinkingLevel.MEDIUM,
                "high": types.ThinkingLevel.HIGH,
                "xhigh": types.ThinkingLevel.HIGH,
            }
            config_kwargs["thinking_config"] = types.ThinkingConfig(
                thinking_level=level_map.get(effort, types.ThinkingLevel.LOW)
            )

        response = client.models.generate_content(
            model=model_name,
            contents=user_prompt,
            config=types.GenerateContentConfig(**config_kwargs),
        )
    except Exception as exc:
        report_llm_usage_sync(
            LLMUsageEvent(
                provider="gemini",
                model=model_name,
                feature="legacy_chat",
                input_tokens=0,
                output_tokens=0,
                cost_usd=0.0,
                latency_ms=int((time.perf_counter() - started) * 1000),
                status="error",
            )
        )
        raise AiChatProviderError(str(exc)) from exc
    finally:
        close = getattr(client, "close", None)
        if callable(close):
            close()

    usage = getattr(response, "usage_metadata", None)
    input_tokens = int(getattr(usage, "prompt_token_count", 0) or 0)
    output_tokens = int(getattr(usage, "candidates_token_count", 0) or 0)
    report_llm_usage_sync(
        LLMUsageEvent(
            provider="gemini",
            model=model_name,
            feature="legacy_chat",
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cost_usd=calculate_cost_usd(input_tokens, output_tokens, model_name),
            latency_ms=int((time.perf_counter() - started) * 1000),
            status="ok",
        )
    )

    content = _extract_gemini_visible_text(response)
    if not content:
        raise AiChatProviderError("Gemini returned an empty chat response")
    return content


def _chat_with_openai_compatible(*, system_prompt: str, user_prompt: str) -> str:
    settings = get_settings()
    base_url = settings.openai_compatible_base_url.strip()
    if not base_url:
        raise AiChatProviderError(
            "OpenAI-compatible base_url is not configured. "
            "Set KHOMELIB_OPENAI_COMPATIBLE_BASE_URL."
        )

    from openai import OpenAI

    client = OpenAI(
        base_url=base_url,
        api_key=settings.openai_compatible_api_key.strip() or "not-needed",
        timeout=max(5.0, float(settings.ai_chat_timeout_seconds)),
    )
    started = time.perf_counter()
    try:
        response = client.chat.completions.create(
            model=settings.ai_chat_model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=settings.ai_chat_temperature,
            max_tokens=settings.ai_chat_max_output_tokens,
        )
    except Exception as exc:
        report_llm_usage_sync(
            LLMUsageEvent(
                provider="openai_compatible",
                model=settings.ai_chat_model,
                feature="legacy_chat",
                input_tokens=0,
                output_tokens=0,
                cost_usd=0.0,
                latency_ms=int((time.perf_counter() - started) * 1000),
                status="error",
            )
        )
        raise AiChatProviderError(str(exc)) from exc
    finally:
        close = getattr(client, "close", None)
        if callable(close):
            close()

    usage = getattr(response, "usage", None)
    input_tokens = int(getattr(usage, "prompt_tokens", 0) or 0)
    output_tokens = int(getattr(usage, "completion_tokens", 0) or 0)
    report_llm_usage_sync(
        LLMUsageEvent(
            provider="openai_compatible",
            model=settings.ai_chat_model,
            feature="legacy_chat",
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cost_usd=calculate_cost_usd(input_tokens, output_tokens, settings.ai_chat_model),
            latency_ms=int((time.perf_counter() - started) * 1000),
            status="ok",
        )
    )

    choices = getattr(response, "choices", None) or []
    if not choices:
        raise AiChatProviderError(
            "OpenAI-compatible endpoint returned an unexpected chat payload"
        )
    message = getattr(choices[0], "message", None)
    content = getattr(message, "content", None)
    text = content.strip() if isinstance(content, str) else ""
    if not text:
        raise AiChatProviderError(
            "OpenAI-compatible endpoint returned an empty chat response"
        )
    return text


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
        if settings.ai_chat_provider == "gemini":
            return _chat_with_gemini(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
            )
        if settings.ai_chat_provider == "openai_compatible":
            return _chat_with_openai_compatible(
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
