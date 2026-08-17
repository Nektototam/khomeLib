"""Chat service - orchestrates the conversational companion experience.

This is the primary surface (Tier 1 starting slice for Phase 0/1 of 022).

Current state: Skeleton only. Will evolve to agentic tool-calling loop
with retrieval, memory injection, and suggested actions.

Per plan.md Phase 0:
- Basic chat that can recall from personal context.
- Return sources + suggested actions (via suggest_action).

Follows:
- /ai-companion-ux for feel and handoff.
- /tool-calling-reliability for robust tool use.
- /conversational-memory for personal priority.
"""

from __future__ import annotations

import json
import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from . import polyphony as polyphony_mod
from .context_window import trim_context_parts
from .llm_client import DEFAULT_TOOLS, get_llm_client, iter_assistant_text_deltas
from .metrics import extract_metrics_from_trace, log_turn_metrics
from .synthesis import plan_synthesis
from .conversation_store import ConversationRewindError

logger = logging.getLogger(__name__)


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
class ChatTurn:
    """One turn in the conversation."""

    user_message: str
    assistant_response: str
    conversation_id: UUID | None = None
    sources: list[dict[str, Any]] | None = None
    suggested_actions: list[dict[str, Any]] | None = None
    retrieval_trace: dict[str, Any] | None = None  # cost/observability


class ChatService:
    """Primary conversational interface.

    Uses real LlmClient (native/Ollama + OpenAI compat) with tool loop.
    Now wires MemoryService (personal Level 0) and ConversationalRetrievalService
    for hierarchical context (personal first).

    Tool execution for the 4 orthogonal tools (search_personal_context, search_library,
    retrieve_chunks, suggest_action) is real (via bound executor).
    """

    def __init__(
        self,
        retrieval_service: Any | None = None,
        memory_service: Any | None = None,
    ) -> None:
        self.retrieval = retrieval_service
        self.memory = memory_service
        self.llm = get_llm_client()
        self._suggested_actions: list[dict[str, Any]] = []

    async def chat(
        self,
        user_id: UUID,
        message: str,
        conversation_id: UUID | None = None,
        user_mood: str | None = None,
        token_sink: Callable[[str], Awaitable[None]] | None = None,
        replace: Literal["none", "assistant", "exchange"] = "none",
    ) -> ChatTurn:
        _turn_start = time.perf_counter()
        logger.info(
            "chat_turn_start user_id=%s message_len=%s has_conversation=%s replace=%s",
            str(user_id),
            len(message),
            bool(conversation_id),
            replace,
        )

        self._suggested_actions = []

        # === Resolve server-authoritative thread (A.3); identity from session ===
        conversation = None
        skip_user_persist = False
        if replace != "none":
            if self.memory is None or conversation_id is None:
                raise ConversationRewindError("replace requires an existing conversation")
            conversation = self.memory.load_conversation(user_id, conversation_id)
            if conversation is None:
                raise ConversationRewindError("replace requires an existing conversation")
            roles = ("assistant",) if replace == "assistant" else ("assistant", "user")
            self.memory.rewind_last_turns(conversation, roles)
            skip_user_persist = replace == "assistant"
        elif self.memory:
            try:
                conversation = self.memory.get_or_create_conversation(
                    user_id, conversation_id=conversation_id
                )
            except Exception as exc:
                logger.exception("memory get_or_create_conversation failed: %s", exc)
                if self.memory and self.memory.db:
                    self.memory.db.rollback()

        # === Real personal + retrieval context (personal always first) ===
        personal_ctx = None
        user_profile: dict[str, Any] = {}
        retrieval_ctx = None
        if self.memory:
            try:
                personal_ctx = await self.memory.get_personal_context(user_id)
            except Exception as exc:
                logger.exception("memory get_personal_context failed: %s", exc)
                if self.memory and self.memory.db:
                    self.memory.db.rollback()
            try:
                user_profile = self.memory.ensure_fresh_profile(user_id)
            except Exception as exc:
                logger.exception("memory ensure_fresh_profile failed: %s", exc)
                if self.memory and self.memory.db:
                    self.memory.db.rollback()

        # === Cost-aware synthesis planning (E.2 / Phase 3) ===
        # Decide retrieval budget before fetching. Stage 2 is triggered by explicit
        # keywords ("сравни", "синтез" etc.) or by a tool depth parameter.
        synth_plan = plan_synthesis(message, voice_count=0)

        if self.retrieval:
            retrieval_ctx = None
            try:
                retrieval_ctx = await self.retrieval.retrieve_context(
                    user_id=user_id,
                    query=message,
                    conversation_id=conversation.id if conversation else None,
                    user_mood=user_mood,
                    max_books=synth_plan.max_books,
                    max_chunks=synth_plan.max_chunks,
                )
            except Exception as exc:
                logger.exception("retrieval retrieve_context failed: %s", exc)
                if self.retrieval and self.retrieval.db:
                    self.retrieval.db.rollback()
                # Recovery: retry with a simplified query and lower budget.
                try:
                    simplified = " ".join(
                        w for w in message.split() if len(w) > 3
                    )[:120]
                    retrieval_ctx = await self.retrieval.retrieve_context(
                        user_id=user_id,
                        query=simplified or message,
                        conversation_id=conversation.id if conversation else None,
                        user_mood=None,
                        max_books=min(synth_plan.max_books, 5),
                        max_chunks=min(synth_plan.max_chunks, 10),
                    )
                except Exception as recovery_exc:
                    logger.exception("retrieval recovery also failed: %s", recovery_exc)
                    if self.retrieval and self.retrieval.db:
                        self.retrieval.db.rollback()

        # Build rich context block for the prompt (personal priority + retrieved hits)
        context_parts: list[str] = []
        context_trimmed_hits = False
        context_trimmed_history = False

        if personal_ctx and personal_ctx.summary:
            context_parts.append(f"ЛИЧНЫЙ КОНТЕКСТ (ВЫСШИЙ ПРИОРИТЕТ):\n{personal_ctx.summary}")

        if personal_ctx and personal_ctx.key_notes:
            notes_block = "\n".join(f"- {n}" for n in personal_ctx.key_notes[:5])
            context_parts.append(f"ЛИЧНЫЕ ЗАМЕТКИ И ВЫДЕЛЕНИЯ (высший приоритет):\n{notes_block}")

        # Long-term user profile (C.3): lightweight signal injected after immediate
        # personal context. Never raw user text; only derived aggregates.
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
            # Scale: context window trim
            max_hits = 10
            hits_to_use = retrieval_ctx.hits[:max_hits]
            if len(retrieval_ctx.hits) > max_hits:
                context_trimmed_hits = True
            hit_lines = []
            for h in hits_to_use:
                loc = h.locator or {}
                hit_lines.append(
                    f"- [{h.source}] {h.title} (id={h.content_item_id})\n"
                    f"  snippet: {h.snippet}\n"
                    f"  locator: {json.dumps(loc, ensure_ascii=False)}"
                )
            context_parts.append("ИЗВЛЕЧЁННЫЙ КОНТЕКСТ ИЗ БИБЛИОТЕКИ:\n" + "\n".join(hit_lines))

        # E.2 polyphony: when the synthesis spans ≥2 distinct books, expose each
        # voice distinctly so the model attributes claims and surfaces divergences
        # instead of homogenizing the authors into one narrator.
        voices = polyphony_mod.build_voices(retrieval_ctx.hits) if retrieval_ctx else []
        is_cross_book = polyphony_mod.is_cross_book(voices)
        if is_cross_book:
            context_parts.append(polyphony_mod.format_voices_block(voices))

        # Server-authoritative conversation recall (A.3 / C.1): recency window
        # verbatim + native pgvector semantic recall of older related turns.
        recency_turns: list[Any] = []
        recall_turns: list[Any] = []
        if self.memory and conversation is not None:
            try:
                recency_turns = self.memory.get_recent_turns(conversation)
                recency_ids = [t.id for t in recency_turns]
                recall_turns = self.memory.get_semantic_recall(
                    conversation, message, exclude_turn_ids=recency_ids
                )
            except Exception as exc:
                logger.exception("conversation recall failed: %s", exc)
                if self.memory and self.memory.db:
                    self.memory.db.rollback()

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

        # Scale: trim context parts to fit small-model context windows while
        # preserving priority order (personal > hits > polyphony > recall).
        trimmed = trim_context_parts(context_parts, budget_chars=6000)
        context_block = "\n\n".join(trimmed.parts)
        if trimmed.dropped_parts:
            context_trimmed_hits = True

        history_block = ""
        # Scale: trim recency window for context window (small models baseline)
        if recency_turns:
            trimmed_history = recency_turns[-8:]
            if len(recency_turns) > 8:
                context_trimmed_history = True
            history_block = "\nНедавняя история разговора (для continuity):\n" + "\n".join(
                f"- {('Ты' if t.role == 'assistant' else 'Пользователь')}: {t.content[:120]}"
                for t in trimmed_history
            )

        # E.2: extra instruction only when several voices are in play.
        cross_book_instruction = ""
        if is_cross_book:
            base = (
                "- ПОЛИФОНИЯ: в контексте несколько книг (ГОЛОСА АВТОРОВ). "
                "Выступи модератором их диалога: атрибутируй каждое утверждение "
                "конкретной книге с локатором, сохрани различимость голосов и добавь "
                "секцию «Где авторы расходятся:». Не давай безатрибутной компиляции."
            )
            if synth_plan.stage.value >= 2:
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

        messages = [
            {"role": "system", "content": WINNING_SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ]

        trace: dict[str, Any] = {
            "phase": "personal-retrieval+tools",
            "provider": getattr(self.llm, "provider", "unknown"),
            "model": getattr(self.llm, "model", "unknown"),
            "retrieval_used": bool(retrieval_ctx and retrieval_ctx.hits),
            "memory_used": bool(personal_ctx),
            "profile_used": bool(user_profile),
            # Phase 3 synthesis planning
            "synthesis_stage": synth_plan.stage.value,
            "synthesis_depth": synth_plan.depth.value,
            "synthesis_reason": synth_plan.reason,
            # Phase 3 basic eval traces
            "memory_turns": len(recency_turns) + len(recall_turns),
            "context_trimmed_hits": context_trimmed_hits,
            "context_trimmed_history": context_trimmed_history,
            "cost_estimate": (
                "medium (targeted on-demand synthesis)"
                if synth_plan.stage.value >= 2
                else "low (retrieval-time synthesis default)"
            ),
            "polyphony": polyphony_mod.polyphony_trace(voices),
        }

        # Bound tool executor (closes over this turn's services + collector for actions)
        async def _execute_tool(tc: Any) -> str | dict:
            try:
                if hasattr(tc, "function"):
                    name = tc.function.name
                    raw_args = tc.function.arguments
                    args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})
                else:
                    fn = tc.get("function", {}) or {}
                    name = fn.get("name")
                    raw_args = fn.get("arguments", "{}")
                    args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})

                if name == "suggest_action":
                    action_type = args.get("action_type", "open_passage")
                    cid = args.get("content_item_id")
                    locator = args.get("locator") or None
                    text_snippet = args.get("text_snippet")
                    reason = args.get("reason", "")
                    # conversation_context required for open_passage / open_book
                    needs_ctx = action_type in ("open_passage", "open_book")
                    conv_ctx = args.get("conversation_context") or (message if needs_ctx else None)

                    action = {
                        "type": action_type,
                        "content_item_id": cid,
                        "locator": locator,
                        "text_snippet": text_snippet,
                        "reason": reason,
                        "conversation_context": conv_ctx,
                    }
                    self._suggested_actions.append(action)

                    return json.dumps(
                        {
                            "status": "action_prepared",
                            "action": action_type,
                            "content_item_id": cid,
                            "reason": reason,
                            "note": (
                                "Proposal only — the user confirms with a click. "
                                "No state is mutated during this turn."
                            ),
                        },
                        ensure_ascii=False,
                    )

                elif name == "search_personal_context":
                    q = args.get("query", message)
                    lim = args.get("limit", 5)
                    if self.memory:
                        pc = await self.memory.get_personal_context(user_id)
                        summary = pc.summary
                        notes = pc.key_notes[:lim]
                        return json.dumps(
                            {
                                "status": "personal_context",
                                "query": q,
                                "summary": summary,
                                "key_notes": notes,
                                "note": (
                                    "Highest priority personal signals. "
                                    "Use these first in synthesis."
                                ),
                            },
                            ensure_ascii=False,
                        )
                    return json.dumps({"status": "no_personal_memory"})

                elif name == "search_library":
                    q = args.get("query", message)
                    mood = args.get("mood")
                    thematic = bool(args.get("thematic", False))
                    seed_ids = args.get("seed_book_ids", [])
                    max_results = args.get("max_results", 20)
                    if self.retrieval:
                        if thematic and seed_ids:
                            seed_uuids = [
                                UUID(s) if isinstance(s, str) else s for s in seed_ids
                            ]
                            hits = await self.retrieval.retrieve_thematic_links(
                                user_id=user_id,
                                seed_book_ids=seed_uuids,
                                query=q,
                                limit=max_results,
                            )
                            note = (
                                "Thematic links: books semantically close to the seed set. "
                                "Use retrieve_chunks for actual passages."
                            )
                        else:
                            effective_query = f"{q} {mood}".strip() if mood else q
                            ctx = await self.retrieval.retrieve_context(
                                user_id=user_id, query=effective_query, user_mood=mood
                            )
                            hits = (ctx.hits or [])[:max_results]
                            note = (
                                "Coarse book candidates (no full text). Use retrieve_chunks "
                                "for actual passages when you need quotes or deep analysis."
                            )
                        books = [
                            {
                                "content_item_id": str(h.content_item_id),
                                "title": h.title,
                                "snippet": h.snippet[:160],
                                "score": h.score,
                                "source": h.source,
                            }
                            for h in hits
                        ]
                        return json.dumps(
                            {
                                "status": "library_results",
                                "query": q,
                                "mood": mood,
                                "thematic": thematic,
                                "books": books,
                                "note": note,
                            },
                            ensure_ascii=False,
                        )
                    return json.dumps({"status": "no_retrieval"})

                elif name == "retrieve_chunks":
                    bids = args.get("book_ids", [])
                    q = args.get("query", "")
                    cross_book = bool(args.get("cross_book", False))
                    depth = args.get("depth", "light")

                    # B.4: hard cap on book count — cross-book synthesis is bounded
                    # at 5 books max, single-book retrieval at 10.
                    MAX_BOOKS_CROSS = 5
                    MAX_BOOKS_SINGLE = 10
                    max_books = MAX_BOOKS_CROSS if cross_book else MAX_BOOKS_SINGLE
                    bids = bids[:max_books]

                    # Depth budget: scale max_chunks by depth level so "deep"
                    # retrieval actually fetches more material.
                    DEPTH_CHUNK_BUDGET = {"light": 8, "medium": 16, "deep": 30}
                    lim = args.get("limit", DEPTH_CHUNK_BUDGET.get(depth, 8))
                    lim = min(lim, DEPTH_CHUNK_BUDGET.get(depth, 8))

                    if self.retrieval:
                        book_uuids = [UUID(b) if isinstance(b, str) else b for b in bids]
                        ch = await self.retrieval._retrieve_fine_chunks_for_books(
                            user_id, book_uuids, q, lim
                        )
                        if cross_book:
                            voices = polyphony_mod.build_voices(ch)
                            if not polyphony_mod.is_cross_book(voices):
                                # Integrity guard: refuse attribution-free cross-book synthesis.
                                return json.dumps(
                                    {
                                        "status": "insufficient_attribution",
                                        "voice_count": len(voices),
                                        "note": (
                                            "Cross-book synthesis requires at least two attributed "
                                            "voices (distinct books). Retrieve more sources before "
                                            "synthesizing."
                                        ),
                                    },
                                    ensure_ascii=False,
                                )
                            return json.dumps(
                                {
                                    "status": "chunks_retrieved_cross_book",
                                    "query": q,
                                    "depth": depth,
                                    "voices": [
                                        {
                                            "content_item_id": str(v.content_item_id),
                                            "title": v.title,
                                            "knowledge_level": v.knowledge_level,
                                            "snippets": v.snippets[:3],
                                            "locators": v.locators[:3],
                                        }
                                        for v in voices
                                    ],
                                    "note": (
                                        "Attribute every claim to a specific book + locator. "
                                        "Add a «Где авторы расходятся:» section. "
                                        "No attribution-free compilation."
                                    ),
                                },
                                ensure_ascii=False,
                            )
                        passages = [
                            {
                                "title": h.title,
                                "snippet": h.snippet,
                                "locator": h.locator,
                                "score": h.score,
                            }
                            for h in ch
                        ]
                        return json.dumps(
                            {
                                "status": "chunks_retrieved",
                                "book_ids": bids,
                                "query": q,
                                "depth": depth,
                                "passages": passages,
                                "note": (
                                    "Grounded passages with exact locators. "
                                    "Cite segmentIndex when using."
                                ),
                            },
                            ensure_ascii=False,
                        )
                    return json.dumps({"status": "no_retrieval"})

                else:
                    return json.dumps({"status": "unknown_tool", "name": name}, ensure_ascii=False)

            except Exception as ex:
                return json.dumps({"error": f"tool execution error: {ex}"}, ensure_ascii=False)

        try:
            # Planning stays non-streaming inside LlmClient; only the final
            # grounded answer is streamed so the UI can show tokens as they arrive.
            response = await self.llm.chat(
                messages=messages,
                tools=DEFAULT_TOOLS,
                stream=True,
                temperature=0.2,
                max_tokens=900,
                tool_executor=_execute_tool,
            )

            assistant_text = ""
            async for delta in iter_assistant_text_deltas(response):
                assistant_text += delta
                if token_sink is not None:
                    await token_sink(delta)

            # Sources from retrieval (personal first)
            sources: list[dict[str, Any]] = []
            if retrieval_ctx and retrieval_ctx.hits:
                for h in retrieval_ctx.hits:
                    sources.append(
                        {
                            "content_item_id": str(h.content_item_id),
                            "title": h.title,
                            "snippet": h.snippet,
                            "source": h.source,
                            "knowledge_level": h.knowledge_level,
                            "locator": h.locator,
                            "score": h.score,
                        }
                    )

            suggested_actions = self._suggested_actions or []

        except Exception as exc:
            logger.exception(
                "llm_client_chat_failed error=%s user_id=%s",
                str(exc),
                str(user_id),
            )
            assistant_text = (
                "Извини, сейчас проблема с подключением к модели. "
                "Я здесь и помню наш контекст — давай попробуем перефразировать "
                "вопрос или вернёмся чуть позже."
            )
            sources = []
            suggested_actions = []

        # Merge any retrieval trace
        if retrieval_ctx and retrieval_ctx.trace:
            trace.update({"retrieval": retrieval_ctx.trace})

        # Emit structured metrics for cost/latency observability (Phase 3).
        turn_duration = time.perf_counter() - _turn_start
        trace["total_duration_s"] = round(turn_duration, 3)
        metrics = extract_metrics_from_trace(trace)
        metrics.total_duration_s = turn_duration
        log_turn_metrics(metrics)

        # Persist both turns server-side (A.3); embeddings stored on PostgreSQL
        # for future semantic recall. Best-effort: chat still returns on failure.
        if self.memory and conversation is not None:
            try:
                if not skip_user_persist:
                    self.memory.append_turn(conversation, "user", message)
                self.memory.append_turn(
                    conversation,
                    "assistant",
                    assistant_text,
                    tool_trace=trace,
                    sources=sources,
                )
            except Exception as exc:
                logger.exception("conversation turn persistence failed: %s", exc)
                if self.memory and self.memory.db:
                    self.memory.db.rollback()

        return ChatTurn(
            user_message=message,
            assistant_response=assistant_text,
            conversation_id=conversation.id if conversation else None,
            sources=sources,
            suggested_actions=suggested_actions,
            retrieval_trace=trace,
        )
