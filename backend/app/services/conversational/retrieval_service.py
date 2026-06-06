"""Conversational retrieval service - hierarchical, cost-aware, personal-first.

Implements the 3-level model from architecture-ai-conversational.md and 022:

Level 0 (highest): Personal context (notes, highlights, opened books, history)
Level 1: Coarse book-level (vectors over 600k for discovery)
Level 2: On-demand fine chunks for the few relevant books (incl. unread)

See:
- research/cost-cross-book-synthesis.md (retrieval-time default)
- /retrieval-design, /on-demand-materialization, /knowledge-prep skills
- plan.md Phase 1 for implementation order

This file is currently a stub. Real implementation will go here in Phase 1.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import UUID


@dataclass
class RetrievalHit:
    content_item_id: UUID
    title: str
    snippet: str
    locator: dict[str, Any] | None = None
    score: float = 0.0
    source: str = "unknown"  # personal | coarse | ondemand


@dataclass
class RetrievalContext:
    hits: list[RetrievalHit]
    personal_context_summary: str | None = None
    trace: dict[str, Any] | None = None  # for observability/cost


class ConversationalRetrievalService:
    """Hierarchical retrieval tuned for companion chat.

    Design goals (from 022 + skills):
    - Personal always first and boosted.
    - Never load the whole 600k into context.
    - On-demand materialization only for books the companion actually "touches".
    - Retrieval-time synthesis is the cheap default for cross-book.
    """

    def __init__(self, db: Any, settings: Any) -> None:
        self.db = db
        self.settings = settings
        # TODO (Phase 1): inject personal_search, semantic, ondemand pipeline

    async def retrieve_context(
        self,
        user_id: UUID,
        query: str,
        conversation_history: list[str] | None = None,
        user_mood: str | None = None,
        max_books: int = 15,
        max_chunks: int = 40,
    ) -> RetrievalContext:
        """Main retrieval entry for chat.

        Current state: stub that returns empty (so chat_service can still function).
        Real version will:
        1. Personal hits (Level 0) — highest weight.
        2. Coarse search (Level 1) if needed.
        3. Ensure on-demand chunks (Level 2) for top candidates.
        4. Merge, rerank, trim for prompt budget.
        5. Return trace with cost signals.
        """
        # Phase 0/early Phase 1 stub
        return RetrievalContext(
            hits=[],
            personal_context_summary="Personal context retrieval not yet wired (Phase 1 item).",
            trace={
                "phase": "stub",
                "personal_hits": 0,
                "coarse_hits": 0,
                "ondemand_books": 0,
                "note": "See tasks.md Phase 1 retrieval & on-demand tasks",
            },
        )
