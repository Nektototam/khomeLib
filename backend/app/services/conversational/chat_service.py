"""Chat service - orchestrates the conversational companion experience.

This is the primary surface (Tier 1 starting slice for Phase 0/1 of 022).

Current state: Skeleton only. Will evolve to agentic tool-calling loop
with retrieval, memory injection, and suggested actions.

Per plan.md Phase 0:
- Basic chat that can recall from personal context.
- Return sources + suggested actions (e.g. open_passage).

Follows:
- /ai-companion-ux for feel and handoff.
- /tool-calling-reliability for robust tool use.
- /conversational-memory for personal priority.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Awaitable, Callable
from uuid import UUID

import logging

from . import polyphony as polyphony_mod
from .llm_client import DEFAULT_TOOLS, get_llm_client

logger = logging.getLogger(__name__)


WINNING_SYSTEM_PROMPT = (
    "Ты — Аристотель, мудрый собеседник и проводник по личной библиотеке пользователя. "
    "Отвечай по-русски, глубоко, точно и уважительно. "
    "\n\nКЛЮЧЕВЫЕ ПРИНЦИПЫ (строго соблюдай):\n"
    "1. ЛИЧНЫЙ КОНТЕКСТ ВСЕГДА ВЫСШИЙ ПРИОРИТЕТ: если есть заметки, выделения, история чтения — начинай с них, интегрируй в ответ в первую очередь. Личное важнее 'объективного' библиотечного знания.\n"
    "2. ЗАЗЕМЛЁННОСТЬ: используй ТОЛЬКО предоставленный контекст (личный + чанки книг). Не выдумывай факты, не ссылайся на внешние знания. Если контекста недостаточно — прямо скажи.\n"
    "3. ТОЧНЫЕ ЦИТАТЫ: когда опираешься на текст книги, передавай точные локаторы (segmentIndex, chapter, page и т.п.), которые есть в контексте. Предлагай открыть отрывок через инструмент open_passage.\n"
    "4. ИНСТРУМЕНТЫ: если запрос требует синтеза идей по центральной теме из нескольких книг — вызывай synthesize_across_books. Для предложения конкретного отрывка — open_passage (всегда передавай conversation_context для возврата).\n"
    "5. СТИЛЬ: глубокий литературно-философский анализ, но кратко и по делу. Структурируй ответ. В конце естественным образом предлагай следующие шаги (открыть книгу, создать заметку, уточнить вопрос).\n"
    "6. ЧЕСТНОСТЬ: если не уверен или контекст противоречив — отрази это.\n"
    "7. ЧЕСТНОСТЬ ГЛУБИНЫ ЗНАНИЯ: различай источники по уровню (knowledge_level). Для personal_read/personal_owned можно говорить как о прочитанном вместе. Для ondemand (найдено в незнакомой книге) и metadata_only (только описание) НЕ используй уверенный «компаньонский» тон «я это читал»; честно отмечай, что это найдено поиском, а не прожито вместе с пользователем. Не имитируй «понимание» там, где есть лишь поиск.\n"
    "8. ПОЛИФОНИЯ (модератор спора авторов): если в контексте есть блок «ГОЛОСА АВТОРОВ», ты — модератор диалога между книгами, а не их усреднённый пересказчик. Атрибутируй каждое синтезированное утверждение конкретной книге (название + локатор). Сохраняй различимость голосов и явно показывай, где авторы расходятся, отдельной секцией «Где авторы расходятся:». Не сливай разные позиции в один гладкий вывод и не выдавай безатрибутную компиляцию — общий вывод допустим только при опоре минимум на два атрибутированных голоса."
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

    Tool execution for synthesize_across_books / open_passage is real (via bound executor).
    """

    def __init__(self, retrieval_service: Any | None = None, memory_service: Any | None = None) -> None:
        self.retrieval = retrieval_service
        self.memory = memory_service
        self.llm = get_llm_client()
        self._suggested_actions: list[dict[str, Any]] = []

    async def chat(
        self,
        user_id: UUID,
        message: str,
        conversation_id: UUID | None = None,
        conversation_history: list[str] | None = None,
        user_mood: str | None = None,
    ) -> ChatTurn:
        logger.info(
            "chat_turn_start user_id=%s message_len=%s has_conversation=%s has_history=%s",
            str(user_id),
            len(message),
            bool(conversation_id),
            bool(conversation_history),
        )

        self._suggested_actions = []

        # === Resolve server-authoritative thread (A.3); identity from session ===
        conversation = None
        if self.memory:
            try:
                conversation = self.memory.get_or_create_conversation(
                    user_id, conversation_id=conversation_id
                )
            except Exception as exc:
                logger.exception("memory get_or_create_conversation failed: %s", exc)

        # === Real personal + retrieval context (personal always first) ===
        personal_ctx = None
        retrieval_ctx = None
        if self.memory:
            try:
                personal_ctx = await self.memory.get_personal_context(user_id)
            except Exception as exc:
                logger.exception("memory get_personal_context failed: %s", exc)

        if self.retrieval:
            try:
                retrieval_ctx = await self.retrieval.retrieve_context(
                    user_id=user_id,
                    query=message,
                    conversation_history=conversation_history,
                    conversation_id=conversation.id if conversation else None,
                    user_mood=user_mood,
                )
            except Exception as exc:
                logger.exception("retrieval retrieve_context failed: %s", exc)

        # Build rich context block for the prompt (personal priority + retrieved hits)
        context_parts: list[str] = []
        context_trimmed_hits = False
        context_trimmed_history = False

        if personal_ctx and personal_ctx.summary:
            context_parts.append(f"ЛИЧНЫЙ КОНТЕКСТ (ВЫСШИЙ ПРИОРИТЕТ):\n{personal_ctx.summary}")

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

        context_block = "\n\n".join(context_parts)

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
        elif conversation_history:
            history_block = "\nНедавняя история разговора (для continuity):\n" + "\n".join(
                f"- {t}" for t in conversation_history[-4:]
            )

        # E.2: extra instruction only when several voices are in play.
        cross_book_instruction = ""
        if is_cross_book:
            cross_book_instruction = (
                "- ПОЛИФОНИЯ: в контексте несколько книг (ГОЛОСА АВТОРОВ). Выступи модератором их диалога: "
                "атрибутируй каждое утверждение конкретной книге с локатором, сохрани различимость голосов "
                "и добавь секцию «Где авторы расходятся:». Не давай безатрибутной компиляции.\n"
            )

        user_content = f"""{context_block}

{history_block}

Текущий запрос пользователя: {message}

Инструкции: 
- Всегда начинай с личного контекста и уважай его приоритет.
- Используй ТОЛЬКО предоставленный контекст (личный + извлечённый).
- Если нужен синтез идей по центральной теме — вызывай инструмент synthesize_across_books.
- Для предложения открыть конкретный отрывок — вызывай open_passage (передавай conversation_context).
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
            "personal_summary": (personal_ctx.summary[:200] if personal_ctx else None),
            "retrieval_trace": (retrieval_ctx.trace if retrieval_ctx else None),
            # Phase 3 basic eval traces
            "memory_turns": len(long_term_history) if 'long_term_history' in locals() else 0,
            "context_trimmed_hits": context_trimmed_hits,
            "context_trimmed_history": context_trimmed_history,
            "cost_estimate": "low (retrieval-time synthesis default)",
            "polyphony": polyphony_mod.polyphony_trace(voices),
        }

        # Bound tool executor (closes over this turn's services + collector for actions)
        async def _execute_tool(tc: Any) -> str | dict:
            try:
                if hasattr(tc, "function"):
                    name = tc.function.name
                    args = json.loads(tc.function.arguments) if isinstance(tc.function.arguments, str) else (tc.function.arguments or {})
                else:
                    fn = tc.get("function", {}) or {}
                    name = fn.get("name")
                    raw_args = fn.get("arguments", "{}")
                    args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})

                if name == "open_passage":
                    cid = args.get("content_item_id")
                    locator = args.get("locator") or {}
                    reason = args.get("reason", "")
                    conv_ctx = args.get("conversation_context", message)

                    action = {
                        "type": "open_passage",
                        "content_item_id": cid,
                        "locator": locator,
                        "reason": reason,
                        "conversation_context": conv_ctx,
                    }
                    self._suggested_actions.append(action)

                    return json.dumps(
                        {
                            "status": "action_prepared",
                            "action": "open_passage",
                            "content_item_id": cid,
                            "locator": locator,
                            "reason": reason,
                            "note": "The reader can use the conversation_context to restore context when returning from the reader.",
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
                                "note": "Highest priority personal signals. Use these first in synthesis.",
                            },
                            ensure_ascii=False,
                        )
                    return json.dumps({"status": "no_personal_memory"})

                elif name == "retrieve_chunks":
                    bids = args.get("book_ids", [])
                    q = args.get("query", "")
                    lim = args.get("limit", 8)
                    if self.retrieval:
                        # Reuse fine retrieval for these books
                        ch = await self.retrieval._retrieve_fine_chunks_for_books(user_id, [UUID(b) if isinstance(b, str) else b for b in bids], q, lim)
                        passages = [
                            {"title": h.title, "snippet": h.snippet, "locator": h.locator, "score": h.score}
                            for h in ch
                        ]
                        return json.dumps(
                            {
                                "status": "chunks_retrieved",
                                "book_ids": bids,
                                "query": q,
                                "passages": passages,
                                "note": "Grounded passages with exact locators. Cite segmentIndex when using.",
                            },
                            ensure_ascii=False,
                        )
                    return json.dumps({"status": "no_retrieval"})

                elif name == "mood_recs":
                    mood = args.get("mood", "")
                    lim = args.get("limit", 5)
                    if self.memory:
                        pc = await self.memory.get_personal_context(user_id)
                        if self.retrieval:
                            ctx = await self.retrieval.retrieve_context(user_id=user_id, query=mood)
                            recs = [{"title": h.title, "snippet": h.snippet[:120], "locator": h.locator} for h in (ctx.hits or [])[:lim]]
                            return json.dumps(
                                {
                                    "status": "mood_recs",
                                    "mood": mood,
                                    "recs": recs,
                                    "personal_context": pc.summary[:100],
                                    "note": "Mood-matched from personal + library. Use for recs or atmosphere.",
                                },
                                ensure_ascii=False,
                            )
                    return json.dumps({"status": "mood_recs_fallback", "mood": mood})

                elif name == "find_thematic_links":
                    ideas = args.get("ideas", [])
                    links = []
                    if self.retrieval:
                        for idea in ideas[:3]:
                            ctx = await self.retrieval.retrieve_context(user_id=user_id, query=idea)
                            links.append({
                                "idea": idea,
                                "related": [h.title for h in (ctx.hits or [])[:2]],
                                "note": "Thematic overlap for recovery/synthesis."
                            })
                    return json.dumps({"status": "thematic_links", "links": links}, ensure_ascii=False)

                elif name == "synthesize_across_books":
                    idea = args.get("central_idea", "")
                    depth = args.get("depth", "light")
                    cands = args.get("candidate_book_ids") or []

                    extra = ""
                    touched = 0
                    clusters = []
                    if self.retrieval:
                        try:
                            # Staged synthesis per research: default retrieval-time (in-prompt), targeted for depth
                            books_to_touch = []
                            if cands:
                                for c in cands:
                                    try:
                                        books_to_touch.append(UUID(c) if isinstance(c, str) else c)
                                    except Exception:
                                        pass
                            extra_ctx = None
                            if not books_to_touch and hasattr(self.retrieval, "retrieve_context"):
                                extra_ctx = await self.retrieval.retrieve_context(user_id=user_id, query=idea or message)
                                books_to_touch = [h.content_item_id for h in (extra_ctx.hits or [])[:5]]
                            if books_to_touch:
                                touched = self.retrieval._ensure_chunks_for_books(user_id, books_to_touch)
                            for bid in books_to_touch:
                                try:
                                    await self.retrieval.promote_to_personal(user_id, bid)
                                except Exception:
                                    pass
                            if extra_ctx and getattr(extra_ctx, "hits", None):
                                extra = " | Additional candidates from retrieval: " + ", ".join(
                                    h.title for h in extra_ctx.hits[:5]
                                )
                                # Simple on-demand clustering for depth=medium/deep (group by book/source for targeted synth)
                                if depth in ("medium", "deep"):
                                    by_book = {}
                                    for h in extra_ctx.hits:
                                        b = h.title or str(h.content_item_id)
                                        by_book.setdefault(b, []).append(h.snippet[:150])
                                    for b, snips in list(by_book.items())[:4]:  # limit clusters
                                        clusters.append({"book": b, "passages": snips[:3], "cluster_summary": f"Key ideas from {b}: " + " | ".join(snips[:2])})
                        except Exception:
                            pass

                    note = "Perform grounded synthesis over the provided personal + library context (on-demand chunks ensured for touched books) for this central idea." + extra
                    if clusters:
                        note += " | Clustered for depth: " + "; ".join(c["cluster_summary"] for c in clusters)

                    return json.dumps(
                        {
                            "status": "synthesis_requested",
                            "central_idea": idea,
                            "depth": depth,
                            "candidates": cands,
                            "ondemand_touched": touched,
                            "clusters": clusters,
                            "note": note,
                        },
                        ensure_ascii=False,
                    )

                else:
                    return json.dumps({"status": "unknown_tool", "name": name}, ensure_ascii=False)

            except Exception as ex:
                return json.dumps({"error": f"tool execution error: {ex}"}, ensure_ascii=False)

        try:
            # Real call. Tool execution now uses the real _execute_tool (personal + retrieval aware).
            response = await self.llm.chat(
                messages=messages,
                tools=DEFAULT_TOOLS,
                stream=False,
                temperature=0.2,
                max_tokens=900,
                tool_executor=_execute_tool,
            )

            # Extract text
            if hasattr(response, "choices"):  # OpenAI-compatible
                assistant_text = response.choices[0].message.content or ""
            elif isinstance(response, dict):
                assistant_text = response.get("message", {}).get("content", "")
            else:
                assistant_text = str(response)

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
                "Я здесь и помню наш контекст — давай попробуем перефразировать вопрос или вернёмся чуть позже."
            )
            sources = []
            suggested_actions = []

        # Merge any retrieval trace
        if retrieval_ctx and retrieval_ctx.trace:
            trace.update({"retrieval": retrieval_ctx.trace})

        # Persist both turns server-side (A.3); embeddings stored on PostgreSQL
        # for future semantic recall. Best-effort: chat still returns on failure.
        if self.memory and conversation is not None:
            try:
                self.memory.append_turn(conversation, "user", message)
                self.memory.append_turn(
                    conversation,
                    "assistant",
                    assistant_text,
                    tool_trace=trace,
                    sources=sources,
                )
            except Exception:
                logger.exception("conversation turn persistence failed")

        return ChatTurn(
            user_message=message,
            assistant_response=assistant_text,
            conversation_id=conversation.id if conversation else None,
            sources=sources,
            suggested_actions=suggested_actions,
            retrieval_trace=trace,
        )
