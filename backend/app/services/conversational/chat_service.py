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

    Now uses the real LlmClient (the pattern tested in the diagnostic scripts:
    native chat + tool loop + streaming final, with personal context priority).

    Retrieval and memory are still being wired (Phase 1), so we pass a minimal
    context. The client handles the tool loop and fallbacks.
    """

    def __init__(self, retrieval_service: Any | None = None, memory_service: Any | None = None) -> None:
        self.retrieval = retrieval_service
        self.memory = memory_service
        self.llm = get_llm_client()

    async def chat(
        self,
        user_id: UUID,
        message: str,
        conversation_history: list[str] | None = None,
        user_mood: str | None = None,
    ) -> ChatTurn:
        logger.info(
            "chat_turn_start",
            user_id=str(user_id),
            message_preview=message[:80],
            has_history=bool(conversation_history),
        )

        # Minimal context for first real integration.
        # TODO (Phase 1): replace with real retrieval + memory injection
        # using the hierarchical approach (personal first) from the architecture.
        personal_context = (
            "Пользователь имеет личные заметки и историю чтения. "
            "Всегда начинай ответ с личного контекста и уважай его приоритет."
        )

        messages = [
            {"role": "system", "content": WINNING_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"""Личный контекст пользователя (высший приоритет):
{personal_context}

Текущий запрос пользователя: {message}

(Инструкция: если запрос требует синтеза идей из заметки и чанков — используй инструмент. В любом случае делай глубокий, grounded ответ на основе предоставленного контекста, с точными локаторами.)""",
            },
        ]

        trace = {
            "phase": "1-real-llm-client",
            "provider": getattr(self.llm, "provider", "unknown"),
            "model": getattr(self.llm, "model", "unknown"),
            "retrieval_used": bool(self.retrieval),
            "memory_used": bool(self.memory),
        }

        try:
            # Real call using the tested pattern.
            # The client runs the tool loop internally (planning + execute + final).
            # For now we use stream=False to return a full turn (streaming can be added to the API later).
            response = await self.llm.chat(
                messages=messages,
                tools=DEFAULT_TOOLS,
                stream=False,
                temperature=0.2,
                max_tokens=900,
            )

            # Extract text (works for both OpenAI style and native style responses)
            if hasattr(response, "choices"):  # OpenAI-compatible
                assistant_text = response.choices[0].message.content or ""
            elif isinstance(response, dict):
                assistant_text = response.get("message", {}).get("content", "")
            else:
                assistant_text = str(response)

            # TODO (real tool execution): the client already did a basic loop.
            # In full implementation the ToolExecutor will run real retrieval / memory / reader actions here
            # and we may do a second LLM call with tool results for the final answer.

            sources = []  # Will come from retrieval later
            suggested_actions = [
                {"type": "open_passage", "note": "will be produced by open_passage tool"},
            ]

        except Exception as exc:
            logger.exception("llm_client_chat_failed", error=str(exc), user_id=str(user_id))
            assistant_text = (
                "Извини, сейчас проблема с подключением к модели. "
                "Я здесь и помню наш контекст — давай попробуем перефразировать вопрос или вернёмся чуть позже."
            )
            sources = []
            suggested_actions = []

        return ChatTurn(
            user_message=message,
            assistant_response=assistant_text,
            sources=sources,
            suggested_actions=suggested_actions,
            retrieval_trace=trace,
        )
