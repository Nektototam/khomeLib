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
from app.services import semantic as semantic_service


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
        seen_ids: set[UUID] = set()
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
                seen_ids.add(item.id)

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

        # === Level 1: Coarse book-level semantic search (reuse semantic.py + pgvector) ===
        coarse_hits_added = 0
        try:
            if self.db and query:
                # Use existing semantic search (book-level vectors on content items)
                # Limit a bit higher then filter duplicates and merge
                sem_req_limit = min(max_books + 10, 30)
                sem_results = semantic_service.semantic_search(
                    self.db,
                    query=query,
                    limit=sem_req_limit,
                    # We can pass filters later; for now broad
                )
                for res in getattr(sem_results, "items", []) or []:
                    cid = res.content_item_id
                    if cid in seen_ids:
                        continue
                    seen_ids.add(cid)

                    title = res.title or "Untitled"
                    snippet = res.snippet or (res.reason or "")[:220]

                    locator = {
                        "type": "coarse_semantic",
                        "semantic_score": getattr(res, "semantic_score", None),
                    }

                    score = getattr(res, "semantic_score", 0.5) or 0.5
                    hits.append(
                        RetrievalHit(
                            content_item_id=cid,
                            title=title,
                            snippet=snippet,
                            locator=locator,
                            score=score,
                            source="coarse",
                        )
                    )
                    coarse_hits_added += 1
                    if len(hits) >= max_books:
                        break

            trace["coarse_hits"] = coarse_hits_added
            logger.debug("conversational retrieval coarse hits added: %s", coarse_hits_added)
        except Exception as exc:
            logger.exception("coarse retrieval failed: %s", exc)
            trace["coarse_error"] = str(exc)[:200]

        # === Basic on-demand / chunk ensure hook (start of Level 2) ===
        # Triggered for "touched" books (top results or via tools like synthesize).
        # For now: ensure search assets for books that have personal artifacts.
        # Full on-demand from storage roots for unread books + temp conversation cache is next iteration.
        ondemand_touched = 0
        top_book_ids = [h.content_item_id for h in hits[: min(5, len(hits))]]
        try:
            ondemand_touched = self._ensure_chunks_for_books(user_id, top_book_ids)
        except Exception as exc:
            logger.exception("on-demand ensure failed: %s", exc)
            trace["ondemand_error"] = str(exc)[:200]

        trace["ondemand_books"] = ondemand_touched
        trace["total_hits_before_fine"] = len(hits)

        # Note: fine chunk retrieval + merge/rerank + strict max_chunks + caching tiers come next.
        trace["note"] = "coarse integrated; basic on-demand ensure for top books; fine + full on-demand + caches pending"

        return RetrievalContext(
            hits=hits,
            personal_context_summary=personal_summary,
            trace=trace,
        )

    def _ensure_chunks_for_books(self, user_id: UUID, book_ids: list[UUID]) -> int:
        """Ensure conversation-usable chunks exist for the given books.

        Current basic implementation:
        - For books the user already has as personal artifact: ensure search segments (via personal_content).
        - Count "touched". 
        - For unread (no artifact): log intent for full on-demand materialization from storage root (future: fetch via Library Connector / content_file, extract, build_search_segments, embed to conv-hot cache).

        This is called from retrieve (top hits) and from tool executor (e.g. synthesize candidates).
        """
        if self.db is None or not book_ids:
            return 0

        from datetime import UTC, datetime
        from pathlib import Path

        from app.services import personal_content as pc
        from app.models.user_content_artifact import UserContentArtifact

        def _now() -> datetime:
            return datetime.now(UTC)

        touched = 0
        for bid in book_ids:
            try:
                artifact = pc.get_personal_copy(self.db, user_id, bid)
                if artifact and artifact.status == "ready" and artifact.search_segment_count > 0:
                    # already good
                    touched += 1
                    continue

                if artifact:
                    # ensure assets (reuses existing logic for personal copies)
                    pc.ensure_search_personal_copy_assets(
                        Path(artifact.storage_path),
                        pc.read_personal_copy_text(artifact) or "",
                    )
                    artifact.last_accessed_at = _now()
                    self.db.commit()
                    touched += 1
                else:
                    # Unread book: on-demand from original storage root would happen here.
                    # For this slice we just count the intent and let higher layers (tools) decide.
                    logger.info(
                        "on-demand materialization intent for unread book %s (would fetch original via storage_root, chunk, embed for conv cache)",
                        bid,
                    )
                    touched += 1  # intent count
            except Exception as ex:
                logger.debug("ensure chunks skip for %s: %s", bid, ex)

        return touched
