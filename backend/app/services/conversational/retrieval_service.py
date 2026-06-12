"""Conversational retrieval service - hierarchical, cost-aware, personal-first.

Implements the 3-level model from architecture-ai-conversational.md and 022:

Level 0 (highest): Personal context (notes, highlights, opened books, history)
Level 1: Coarse book-level (vectors over 600k for discovery)
Level 2: On-demand fine chunks for the few relevant books (incl. unread)

See:
- research/cost-cross-book-synthesis.md (retrieval-time default)
- /retrieval-design, /on-demand-materialization, /knowledge-prep skills
- plan.md Phase 1 for implementation order

Phase 1 work in progress: personal (Level 0) is now real; coarse + on-demand stubs.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact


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


logger = logging.getLogger(__name__)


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
        # TODO (Phase 1): wire personal_search, semantic coarse, ondemand pipeline + caching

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

        Current implementation:
        - Always does personal Level 0 first (user's own artifacts, recent first).
        - Coarse (Level 1) and on-demand (Level 2) are still stubbed (return no extra hits).
        - Returns formatted hits + trace for cost/observability.
        """
        hits: list[RetrievalHit] = []
        trace: dict[str, Any] = {
            "phase": "personal-first",
            "personal_hits": 0,
            "coarse_hits": 0,
            "ondemand_books": 0,
            "query": query[:120] if query else "",
        }
        personal_summary = None

        if self.db is None:
            return RetrievalContext(
                hits=[],
                personal_context_summary="No DB — personal retrieval skipped.",
                trace={**trace, "note": "no-db"},
            )

        # === Level 0: Personal artifacts (highest priority) ===
        try:
            stmt = (
                select(UserContentArtifact)
                .where(UserContentArtifact.user_id == user_id)
                .options(selectinload(UserContentArtifact.content_item))
                .order_by(UserContentArtifact.last_accessed_at.desc())
                .limit(max_books)
            )
            artifacts = list(self.db.scalars(stmt).all())

            for art in artifacts:
                item = art.content_item
                if not item or item.is_deleted:
                    continue

                title = item.title or "Untitled"
                snippet = (
                    item.summary
                    or item.annotation
                    or item.description
                    or (f"Personal copy, {art.char_count} chars" if art.char_count else "Personal engagement")
                )
                snippet = snippet[:220] if isinstance(snippet, str) else str(snippet)[:220]

                locator = {
                    "type": "personal_artifact",
                    "artifact_id": str(art.id),
                    "last_accessed_at": art.last_accessed_at.isoformat() if art.last_accessed_at else None,
                    "storage_path": art.storage_path,
                }

                hits.append(
                    RetrievalHit(
                        content_item_id=item.id,
                        title=title,
                        snippet=snippet,
                        locator=locator,
                        score=1.0,  # strong personal boost
                        source="personal",
                    )
                )

            trace["personal_hits"] = len(hits)
            if hits:
                personal_summary = f"Personal hits: {len(hits)} recent items from user's library (priority)."
            logger.debug("conversational retrieval personal hits: %s for user %s", len(hits), user_id)

        except Exception as exc:
            logger.exception("personal retrieval failed: %s", exc)
            trace["personal_error"] = str(exc)[:200]

        # === Level 1 + 2 stubs for now (coarse semantic + on-demand chunks) ===
        # Future: call semantic.semantic_search (coarse), then for top books ensure chunks via on-demand,
        # then fine retrieval on chunks. Merge + rerank. Respect max_chunks.
        # For cost control: only on-demand the books the model "touches" via tools or top results.
        trace["coarse_hits"] = 0
        trace["ondemand_books"] = 0
        trace["note"] = "coarse + on-demand not yet implemented (Phase 1)"

        return RetrievalContext(
            hits=hits,
            personal_context_summary=personal_summary,
            trace=trace,
        )
