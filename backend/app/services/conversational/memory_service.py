"""Memory service for conversational companion.

Handles:
- Injection of personal context (notes, highlights, reading history) as highest priority.
- Conversation history summarization / recent turns.
- Long-term user profile building (future).

See /conversational-memory skill and plan.md Phase 1/3.

Stub for now — will be wired into chat_service during Phase 1.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import UUID


@dataclass
class PersonalContext:
    summary: str
    key_notes: list[str]
    recent_books: list[str]
    trace: dict[str, Any] | None = None


class MemoryService:
    """Provides personal memory signals for the companion."""

    def __init__(self, db: Any) -> None:
        self.db = db
        # TODO: integrate with personalization + user_content_artifacts

    async def get_personal_context(self, user_id: UUID) -> PersonalContext:
        """Highest priority signal for every chat turn."""
        # Phase 0 stub
        return PersonalContext(
            summary="Personal memory not yet connected (will use existing 011/012 artifacts).",
            key_notes=[],
            recent_books=[],
            trace={"phase": "stub"},
        )
