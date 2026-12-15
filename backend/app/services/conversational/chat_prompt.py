"""Prompt templates, context serialization, and source selection for ChatService."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from app.core.config import get_settings

from . import polyphony as polyphony_mod
from .context_window import trim_context_parts

_SYSTEM_IDENTITY = (
    "Ты — Аристотель, мудрый собеседник и проводник по личной библиотеке пользователя. "
    "Отвечай по-русски, глубоко, точно и уважительно."
)

_SYSTEM_PRINCIPLES = [
    (
        "1. ЛИЧНЫЙ КОНТЕКСТ ВСЕГДА ВЫСШИЙ ПРИОРИТЕТ: если есть заметки, выделения, "
        "история чтения — начинай с них, интегрируй в ответ в первую очередь. "
        "Личное важнее 'объективного' библиотечного знания."
    ),
    (
        "2. ЗАЗЕМЛЁННОСТЬ: используй ТОЛЬКО предоставленный контекст (личный + чанки книг). "
        "Не выдумывай факты, не ссылайся на внешние знания. "
        "Если контекста недостаточно — прямо скажи."
    ),
    (
        "3. ТОЧНЫЕ ЦИТАТЫ: когда опираешься на текст книги, передавай точные локаторы "
        "(segmentIndex, chapter, page и т.п.), которые есть в контексте. "
        "Предлагай открыть отрывок через инструмент suggest_action (action_type=open_passage)."
    ),
    (
        "4. ИНСТРУМЕНТЫ (4 ортогональных): search_personal_context — личные заметки/история "
        "(высший приоритет, первым); search_library — поиск книг по смыслу/настроению/теме; "
        "retrieve_chunks — реальные текстовые фрагменты из конкретных книг "
        "(cross_book=true для кросс-книжного синтеза с атрибуцией голосов); "
        "suggest_action — предложить пользователю действие кнопкой "
        "(open_passage/open_book/create_note/highlight/add_to_selection; "
        "для open_passage/open_book всегда передавай conversation_context)."
    ),
    (
        "5. СТИЛЬ: глубокий литературно-философский анализ, но кратко и по делу. "
        "Структурируй ответ. В конце естественным образом предлагай следующие шаги "
        "(открыть книгу, создать заметку, уточнить вопрос)."
    ),
    "6. ЧЕСТНОСТЬ: если не уверен или контекст противоречив — отрази это.",
    (
        "7. ЧЕСТНОСТЬ ГЛУБИНЫ ЗНАНИЯ: различай источники по уровню (knowledge_level). "
        "Для personal_read/personal_owned можно говорить как о прочитанном вместе. "
        "Для ondemand (найдено в незнакомой книге) и metadata_only (только описание) "
        "НЕ используй уверенный «компаньонский» тон «я это читал»; честно отмечай, "
        "что это найдено поиском, а не прожито вместе с пользователем. "
        "Не имитируй «понимание» там, где есть лишь поиск."
    ),
    (
        "8. ПОЛИФОНИЯ (модератор спора авторов): если в контексте есть блок «ГОЛОСА АВТОРОВ», "
        "ты — модератор диалога между книгами, а не их усреднённый пересказчик. "
        "Атрибутируй каждое синтезированное утверждение конкретной книге (название + локатор). "
        "Сохраняй различимость голосов и явно показывай, где авторы расходятся, "
        "отдельной секцией «Где авторы расходятся:». Не сливай разные позиции в один "
        "гладкий вывод и не выдавай безатрибутную компиляцию — общий вывод допустим "
        "только при опоре минимум на два атрибутированных голоса."
    ),
]

WINNING_SYSTEM_PROMPT = (
    _SYSTEM_IDENTITY + "\n\nКЛЮЧЕВЫЕ ПРИНЦИПЫ (строго соблюдай):\n" + "\n".join(_SYSTEM_PRINCIPLES)
)


@dataclass
class TurnSnapshot:
    role: str
    content: str


def _select_prompt_hits(hits: list[Any], max_hits: int = 10) -> list[Any]:
    """Keep fine excerpts ahead of coarse metadata candidates when trimming prompt hits."""
    if len(hits) <= max_hits:
        return list(hits)
    fine_hits = [h for h in hits if getattr(h, "source", None) in ("fine", "ondemand-fine")]
    other_hits = [
        h for h in hits if getattr(h, "source", None) not in ("fine", "ondemand-fine")
    ]
    return (fine_hits + other_hits)[:max_hits]


def _serialize_source_hit(hit: Any) -> dict[str, Any]:
    return {
        "content_item_id": str(hit.content_item_id),
        "title": hit.title,
        "snippet": hit.snippet,
        "source": hit.source,
        "knowledge_level": getattr(hit, "knowledge_level", "unknown"),
        "locator": hit.locator,
        "score": hit.score,
    }


def _merge_sources(base_hits: list[Any], tool_hits: list[Any]) -> list[dict[str, Any]]:
    merged: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for hit in [*base_hits, *tool_hits]:
        locator_key = json.dumps(getattr(hit, "locator", None) or {}, sort_keys=True)
        dedupe_key = (str(hit.content_item_id), locator_key)
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        merged.append(_serialize_source_hit(hit))
    return merged


@dataclass
class BuiltPrompt:
    messages: list[dict[str, str]]
    context_trimmed_hits: bool
    context_trimmed_history: bool
    voices: list[Any]


def build_chat_messages(
    *,
    message: str,
    personal_ctx: Any,
    user_profile: dict[str, Any],
    retrieval_ctx: Any,
    recency_turns: list[Any],
    recall_turns: list[Any],
    synth_stage_value: int,
    budget_chars: int | None = None,
) -> BuiltPrompt:
    context_parts: list[str] = []
    context_trimmed_hits = False
    context_trimmed_history = False

    if personal_ctx and personal_ctx.summary:
        context_parts.append(f"ЛИЧНЫЙ КОНТЕКСТ (ВЫСШИЙ ПРИОРИТЕТ):\n{personal_ctx.summary}")

    if personal_ctx and personal_ctx.key_notes:
        notes_block = "\n".join(f"- {n}" for n in personal_ctx.key_notes[:5])
        context_parts.append(f"ЛИЧНЫЕ ЗАМЕТКИ И ВЫДЕЛЕНИЯ (высший приоритет):\n{notes_block}")

    if user_profile:
        profile_lines: list[str] = []
        top_authors = user_profile.get("top_authors") or []
        top_languages = user_profile.get("top_languages") or []
        note_themes = user_profile.get("note_theme_hints") or []
        if top_authors:
            profile_lines.append(f"- Предпочитаемые авторы: {', '.join(top_authors[:3])}")
        if top_languages:
            profile_lines.append(f"- Языки библиотеки: {', '.join(top_languages[:3])}")
        if note_themes:
            profile_lines.append(
                "- Повторяющиеся темы в заметках: " + "; ".join(note_themes[:3])
            )
        if profile_lines:
            context_parts.append(
                "ДОЛГОСРОЧНЫЙ ПРОФИЛЬ ЧИТАТЕЛЯ:\n" + "\n".join(profile_lines)
            )

    if retrieval_ctx and retrieval_ctx.hits:
        max_hits = 10
        hits_to_use = _select_prompt_hits(retrieval_ctx.hits, max_hits=max_hits)
        if len(retrieval_ctx.hits) > max_hits:
            context_trimmed_hits = True
        hit_lines = [
            (
                f"- [{h.source}] {h.title} (id={h.content_item_id})\n"
                f"  snippet: {h.snippet}\n"
                f"  locator: {json.dumps(h.locator or {}, ensure_ascii=False)}"
            )
            for h in hits_to_use
        ]
        context_parts.append("ИЗВЛЕЧЁННЫЙ КОНТЕКСТ ИЗ БИБЛИОТЕКИ:\n" + "\n".join(hit_lines))

    voices = polyphony_mod.build_voices(retrieval_ctx.hits) if retrieval_ctx else []
    is_cross_book = polyphony_mod.is_cross_book(voices)
    if is_cross_book:
        context_parts.append(polyphony_mod.format_voices_block(voices))

    if recall_turns:
        context_parts.append(
            "СЕМАНТИЧЕСКИ СВЯЗАННЫЕ ПРОШЛЫЕ РЕПЛИКИ (recall):\n"
            + "\n".join(
                f"- {('Ты' if t.role == 'assistant' else 'Пользователь')}: {t.content[:160]}"
                for t in recall_turns
            )
        )

    if not context_parts:
        context_parts.append("Контекст: личная библиотека пользователя (пока нет записей).")

    effective_budget = (
        budget_chars
        if budget_chars is not None
        else get_settings().ai_chat_context_budget_chars
    )
    trimmed = trim_context_parts(context_parts, budget_chars=effective_budget)
    context_block = "\n\n".join(trimmed.parts)
    if trimmed.dropped_parts:
        context_trimmed_hits = True

    history_block = ""
    if recency_turns:
        trimmed_history = recency_turns[-8:]
        if len(recency_turns) > 8:
            context_trimmed_history = True
        history_block = "\nНедавняя история разговора (для continuity):\n" + "\n".join(
            f"- {('Ты' if t.role == 'assistant' else 'Пользователь')}: {t.content[:120]}"
            for t in trimmed_history
        )

    cross_book_instruction = ""
    if is_cross_book:
        base = (
            "- ПОЛИФОНИЯ: в контексте несколько книг (ГОЛОСА АВТОРОВ). "
            "Выступи модератором их диалога: атрибутируй каждое утверждение "
            "конкретной книге с локатором, сохрани различимость голосов и добавь "
            "секцию «Где авторы расходятся:». Не давай безатрибутной компиляции."
        )
        if synth_stage_value >= 2:
            base += (
                " Для этого глубокого сравнения структурируй ответ: "
                "(1) краткая сводка, (2) позиция каждого автора с цитатами, "
                "(3) явная секция расхождений, (4) возможные следующие шаги."
            )
        cross_book_instruction = base + "\n"

    user_content = f"""{context_block}

{history_block}

Текущий запрос пользователя: {message}

Инструкции:
- Всегда начинай с личного контекста и уважай его приоритет.
- Используй ТОЛЬКО предоставленный контекст (личный + извлечённый).
- Если нужны книги по смыслу/настроению/теме — вызывай search_library;
  для реальных цитат из книг — retrieve_chunks
  (cross_book=true для кросс-книжного синтеза с атрибуцией голосов).
- Для предложения открыть отрывок/книгу или создать заметку — вызывай suggest_action
  (для open_passage/open_book передавай conversation_context).
- В ответе давай точные локаторы и предлагай следующие шаги (открыть книгу и т.д.).
{cross_book_instruction}"""

    return BuiltPrompt(
        messages=[
            {"role": "system", "content": WINNING_SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ],
        context_trimmed_hits=context_trimmed_hits,
        context_trimmed_history=context_trimmed_history,
        voices=voices,
    )
