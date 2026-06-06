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

from dataclasses import dataclass
from typing import Any
from uuid import UUID

from app.core.logging import get_logger

logger = get_logger(__name__)


@dataclass
class ChatTurn:
    """One turn in the conversation."""

    user_message: str
    assistant_response: str
    sources: list[dict[str, Any]] | None = None
    suggested_actions: list[dict[str, Any]] | None = None
    retrieval_trace: dict[str, Any] | None = None  # cost/observability


class ChatService:
    """Primary conversational interface.

    In later phases this will:
    - Call retrieval_service for hierarchical context (personal first).
    - Inject memory + recent history.
    - Use tool calling (Ollama-compatible) for search/retrieve/synthesize.
    - Return suggested actions that integrate with reader (per 021 evolution).
    """

    def __init__(self, retrieval_service: Any | None = None, memory_service: Any | None = None) -> None:
        self.retrieval = retrieval_service
        self.memory = memory_service
        # TODO (Phase 1): wire real retrieval + memory when implemented

    async def chat(
        self,
        user_id: UUID,
        message: str,
        conversation_history: list[str] | None = None,
        user_mood: str | None = None,
    ) -> ChatTurn:
        """Main entry point for a chat turn.

        Current skeleton: simple echo + note that full retrieval is coming.
        This lets us smoke-test the surface quickly (Phase 0 exit criteria).
        """
        logger.info(
            "chat_turn_start",
            user_id=str(user_id),
            message_preview=message[:80],
            has_history=bool(conversation_history),
        )

        # Phase 0 stub: personal context will come from retrieval_service later
        # For now, acknowledge and point to the plan.
        response = (
            "Я — Аристотель, твой AI-компаньон. "
            "Полноценный retrieval с личным контекстом и on-demand для непрочитанных книг "
            "появится в Phase 1. Пока это заглушка для smoke-теста поверхности.\n\n"
            f"Ты сказал: «{message}».\n\n"
            "Следующий шаг: подключим retrieval_service (personal priority + coarse + on-demand)."
        )

        trace = {
            "phase": "0-stub",
            "retrieval_used": False,
            "note": "See tasks.md Phase 0 for next items",
        }

        return ChatTurn(
            user_message=message,
            assistant_response=response,
            sources=[],
            suggested_actions=[
                {"type": "open_passage", "note": "will be real after retrieval"},
            ],
            retrieval_trace=trace,
        )
