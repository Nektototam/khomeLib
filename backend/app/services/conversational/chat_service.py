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

import logging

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
    "6. ЧЕСТНОСТЬ: если не уверен или контекст противоречив — отрази это."
)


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
            "chat_turn_start user_id=%s message_preview=%s has_history=%s",
            str(user_id),
            message[:80],
            bool(conversation_history),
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

        return ChatTurn(
            user_message=message,
            assistant_response=assistant_text,
            sources=sources,
            suggested_actions=suggested_actions,
            retrieval_trace=trace,
        )
