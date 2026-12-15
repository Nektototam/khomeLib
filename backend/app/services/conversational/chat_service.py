"""Chat service - orchestrates the conversational companion experience."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from app.core.config import get_settings

from . import polyphony as polyphony_mod
from .chat_prompt import (
    WINNING_SYSTEM_PROMPT,
    TurnSnapshot,
    _merge_sources,
    _select_prompt_hits,
    build_chat_messages,
)
from .chat_tools import execute_chat_tool
from .conversation_store import ConversationRewindError
from .llm_client import DEFAULT_TOOLS, LlmClient, get_llm_client, iter_assistant_text_deltas
from .memory_service import MemoryService
from .metrics import extract_metrics_from_trace, log_turn_metrics
from .retrieval_service import ConversationalRetrievalService
from .synthesis import plan_synthesis

logger = logging.getLogger(__name__)

__all__ = [
    "ChatService",
    "ChatTurn",
    "WINNING_SYSTEM_PROMPT",
    "_select_prompt_hits",
]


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
    """Conversational companion backed by LlmClient + Memory + Retrieval."""

    def __init__(
        self,
        retrieval_service: Any | None = None,
        memory_service: Any | None = None,
        session_factory: Callable[[], AbstractContextManager[Any]] | None = None,
        offload_sync: bool = False,
    ) -> None:
        self.retrieval = retrieval_service
        self.memory = memory_service
        self.session_factory = session_factory
        self.offload_sync = offload_sync
        self.llm = get_llm_client()

    async def aclose(self) -> None:
        aclose = getattr(self.llm, "aclose", None)
        if callable(aclose):
            await aclose()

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
        settings = get_settings()
        logger.info(
            "chat_turn_start user_id=%s message_len=%s has_conversation=%s replace=%s",
            str(user_id),
            len(message),
            bool(conversation_id),
            replace,
        )

        suggested_actions: list[dict[str, Any]] = []
        tool_sources: list[Any] = []
        synth_plan = plan_synthesis(message, voice_count=0)

        resolved_conversation_id: UUID | None = conversation_id
        conversation = None
        skip_user_persist = False
        personal_ctx = None
        user_profile: dict[str, Any] = {}
        retrieval_ctx = None
        recency_turns: list[Any] = []
        recall_turns: list[Any] = []

        async def _load_turn_inputs(mem: Any, ret: Any, *, snapshot_turns: bool) -> None:
            nonlocal conversation, resolved_conversation_id, skip_user_persist
            nonlocal personal_ctx, user_profile, retrieval_ctx, recency_turns, recall_turns

            if replace != "none":
                if mem is None or conversation_id is None:
                    raise ConversationRewindError("replace requires an existing conversation")
                conversation = mem.load_conversation(user_id, conversation_id)
                if conversation is None:
                    raise ConversationRewindError("replace requires an existing conversation")
                roles = ("assistant",) if replace == "assistant" else ("assistant", "user")
                mem.rewind_last_turns(conversation, roles)
                skip_user_persist = replace == "assistant"
                resolved_conversation_id = conversation.id
            elif mem:
                try:
                    conversation = mem.get_or_create_conversation(
                        user_id, conversation_id=conversation_id
                    )
                    resolved_conversation_id = conversation.id if conversation else None
                except Exception as exc:
                    logger.exception("memory get_or_create_conversation failed: %s", exc)
                    if mem.db:
                        mem.db.rollback()

            if mem:
                try:
                    personal_ctx = await mem.get_personal_context(user_id)
                except Exception as exc:
                    logger.exception("memory get_personal_context failed: %s", exc)
                    if mem.db:
                        mem.db.rollback()
                try:
                    user_profile = mem.ensure_fresh_profile(user_id)
                except Exception as exc:
                    logger.exception("memory ensure_fresh_profile failed: %s", exc)
                    if mem.db:
                        mem.db.rollback()

            if ret:
                try:
                    retrieval_ctx = await ret.retrieve_context(
                        user_id=user_id,
                        query=message,
                        conversation_id=resolved_conversation_id,
                        user_mood=user_mood,
                        max_books=synth_plan.max_books,
                        max_chunks=synth_plan.max_chunks,
                    )
                except Exception as exc:
                    logger.exception("retrieval retrieve_context failed: %s", exc)
                    if ret.db:
                        ret.db.rollback()
                    try:
                        simplified = " ".join(w for w in message.split() if len(w) > 3)[:120]
                        retrieval_ctx = await ret.retrieve_context(
                            user_id=user_id,
                            query=simplified or message,
                            conversation_id=resolved_conversation_id,
                            user_mood=None,
                            max_books=min(synth_plan.max_books, 5),
                            max_chunks=min(synth_plan.max_chunks, 10),
                        )
                    except Exception as recovery_exc:
                        logger.exception("retrieval recovery also failed: %s", recovery_exc)
                        if ret.db:
                            ret.db.rollback()

            if mem and conversation is not None:
                try:
                    raw_recency = mem.get_recent_turns(conversation)
                    recency_ids = [t.id for t in raw_recency]
                    raw_recall = mem.get_semantic_recall(
                        conversation, message, exclude_turn_ids=recency_ids
                    )
                    if snapshot_turns:
                        recency_turns = [
                            TurnSnapshot(role=t.role, content=t.content) for t in raw_recency
                        ]
                        recall_turns = [
                            TurnSnapshot(role=t.role, content=t.content) for t in raw_recall
                        ]
                    else:
                        recency_turns = raw_recency
                        recall_turns = raw_recall
                except Exception as exc:
                    logger.exception("conversation recall failed: %s", exc)
                    if mem.db:
                        mem.db.rollback()

        if self.session_factory is not None:
            def _run_phase1_sync() -> None:
                async def _runner() -> None:
                    with self.session_factory() as phase_db:
                        phase_mem = MemoryService(phase_db)
                        phase_ret = ConversationalRetrievalService(phase_db, settings)
                        await _load_turn_inputs(phase_mem, phase_ret, snapshot_turns=True)

                asyncio.run(_runner())

            if self.offload_sync:
                await asyncio.to_thread(_run_phase1_sync)
            else:
                with self.session_factory() as phase_db:
                    phase_mem = MemoryService(phase_db)
                    phase_ret = ConversationalRetrievalService(phase_db, settings)
                    await _load_turn_inputs(phase_mem, phase_ret, snapshot_turns=True)
            conversation = None
        else:
            await _load_turn_inputs(self.memory, self.retrieval, snapshot_turns=False)

        built = build_chat_messages(
            message=message,
            personal_ctx=personal_ctx,
            user_profile=user_profile,
            retrieval_ctx=retrieval_ctx,
            recency_turns=recency_turns,
            recall_turns=recall_turns,
            synth_stage_value=synth_plan.stage.value,
            budget_chars=settings.ai_chat_context_budget_chars,
        )

        synthesis_tier: Literal["fast", "strong"] = (
            "strong"
            if (synth_plan.stage.value >= 2 or polyphony_mod.is_cross_book(built.voices))
            else "fast"
        )

        trace: dict[str, Any] = {
            "phase": "personal-retrieval+tools",
            "provider": getattr(self.llm, "provider", "unknown"),
            "model": getattr(self.llm, "model", "unknown"),
            "retrieval_used": bool(retrieval_ctx and retrieval_ctx.hits),
            "memory_used": bool(personal_ctx),
            "profile_used": bool(user_profile),
            "synthesis_stage": synth_plan.stage.value,
            "synthesis_depth": synth_plan.depth.value,
            "synthesis_tier": synthesis_tier,
            "synthesis_reason": synth_plan.reason,
            "memory_turns": len(recency_turns) + len(recall_turns),
            "context_trimmed_hits": built.context_trimmed_hits,
            "context_trimmed_history": built.context_trimmed_history,
            "cost_estimate": (
                "medium (targeted on-demand synthesis)"
                if synth_plan.stage.value >= 2
                else "low (retrieval-time synthesis default)"
            ),
            "polyphony": polyphony_mod.polyphony_trace(built.voices),
        }

        async def _execute_tool(tc: Any) -> str:
            return await execute_chat_tool(
                tc,
                user_id=user_id,
                message=message,
                resolved_conversation_id=resolved_conversation_id,
                settings=settings,
                retrieval=self.retrieval,
                memory=self.memory,
                session_factory=self.session_factory,
                offload_sync=self.offload_sync,
                suggested_actions=suggested_actions,
                tool_sources=tool_sources,
            )

        try:
            chat_kwargs: dict[str, Any] = {}
            if isinstance(self.llm, LlmClient):
                chat_kwargs["synthesis_tier"] = synthesis_tier
            response = await self.llm.chat(
                messages=built.messages,
                tools=DEFAULT_TOOLS,
                stream=True,
                temperature=settings.ai_chat_temperature,
                max_tokens=settings.ai_chat_max_output_tokens,
                tool_executor=_execute_tool,
                **chat_kwargs,
            )

            assistant_text = ""
            async for delta in iter_assistant_text_deltas(response):
                assistant_text += delta
                if token_sink is not None:
                    await token_sink(delta)

            base_hits = retrieval_ctx.hits if retrieval_ctx and retrieval_ctx.hits else []
            sources = _merge_sources(base_hits, tool_sources)
            returned_actions = list(suggested_actions)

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
            returned_actions = []

        if retrieval_ctx and retrieval_ctx.trace:
            trace.update({"retrieval": retrieval_ctx.trace})

        turn_duration = time.perf_counter() - _turn_start
        trace["total_duration_s"] = round(turn_duration, 3)
        metrics = extract_metrics_from_trace(trace)
        metrics.total_duration_s = turn_duration
        log_turn_metrics(metrics)

        if self.session_factory is not None and resolved_conversation_id is not None:
            def _persist_short_lived() -> None:
                with self.session_factory() as persist_db:
                    mem = MemoryService(persist_db)
                    try:
                        conv = mem.load_conversation(user_id, resolved_conversation_id)
                        if conv is None:
                            return
                        if not skip_user_persist:
                            mem.append_turn(conv, "user", message)
                        mem.append_turn(
                            conv,
                            "assistant",
                            assistant_text,
                            tool_trace=trace,
                            sources=sources,
                        )
                    except Exception as exc:
                        logger.exception("conversation turn persistence failed: %s", exc)
                        persist_db.rollback()

            if self.offload_sync:
                await asyncio.to_thread(_persist_short_lived)
            else:
                _persist_short_lived()
        elif self.memory and conversation is not None:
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
            conversation_id=resolved_conversation_id,
            sources=sources,
            suggested_actions=returned_actions,
            retrieval_trace=trace,
        )
