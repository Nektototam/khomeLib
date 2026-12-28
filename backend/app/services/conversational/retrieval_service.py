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

import hashlib
import json
import logging
import shutil
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact
from app.schemas.search import SemanticSearchRequest
from app.services import content_items as content_items_service
from app.services import semantic as semantic_service
from app.services.conversational.chunking import build_conversational_chunks
from app.services.ingestion.archive import extract_text_on_demand
from app.services.personal_content import (
    get_personal_copy,
    read_personal_copy_search_segments,
)


@dataclass
class RetrievalHit:
    content_item_id: UUID
    title: str
    snippet: str
    locator: dict[str, Any] | None = None
    score: float = 0.0
    source: str = "unknown"  # personal | coarse | fine | ondemand-fine
    knowledge_level: str = ""  # E.1: personal_read | personal_owned | ondemand | metadata_only

    def __post_init__(self) -> None:
        if not self.knowledge_level:
            self.knowledge_level = knowledge_level_for_source(self.source)


def knowledge_level_for_source(source: str) -> str:
    """Map an internal retrieval source to an honest knowledge level (E.1).

    The UI uses this to avoid implying "understanding" where there is only search:
    - personal_read   — full personal copy we cite actual passages from (read together).
    - personal_owned  — user engaged with the book (Level 0 artifact) without confirmed deep text.
    - ondemand        — materialized on the fly from an unread book (Level 2).
    - metadata_only   — only metadata/summary, no chunk text (Level 1).
    """
    return {
        "fine": "personal_read",
        "personal": "personal_owned",
        "ondemand-fine": "ondemand",
        "coarse": "metadata_only",
    }.get(source, "metadata_only")



@dataclass
class RetrievalContext:
    hits: list[RetrievalHit]
    personal_context_summary: str | None = None
    trace: dict[str, Any] | None = None  # for observability/cost


logger = logging.getLogger(__name__)


# === Transient on-demand cache (B.1-B.4 in data-model.md) ===
#
# Authoritative layout (session-scoped + TTL + content-hash invalidation):
#   data/conversation-caches/<user_id>/<conversation_id>/<content_item_id>/
#       segments.json  # paragraph chunks (B.1)
#       meta.json      # { source_content_hash, created_at, last_access_at }
#
# Indefinite per-user-per-book caching is forbidden (privacy + scale). Eviction
# happens after CONVERSATION_CACHE_TTL of inactivity (B.3) or when the source
# file hash changes (B.2).

CONVERSATION_CACHE_BASE = Path("data/conversation-caches")
# Placeholder scope until server-authoritative conversation_id exists (DB slice).
# Keeps the on-disk layout spec-compatible so it can accept a real id without a
# second migration. See spec 022 data-model.md "Transient on-demand cache".
DEFAULT_CONVERSATION_SCOPE = "_session"
DEFAULT_CONVERSATION_CACHE_TTL_MINUTES = 45


def conversation_cache_dir(
    user_id: UUID,
    content_item_id: UUID,
    conversation_id: UUID | str | None = None,
    base: Path | None = None,
) -> Path:
    """Resolve the cache directory for one (user, conversation, book) triple."""
    root = base or CONVERSATION_CACHE_BASE
    scope = str(conversation_id) if conversation_id else DEFAULT_CONVERSATION_SCOPE
    return root / str(user_id) / scope / str(content_item_id)


def compute_source_content_hash(content_file: Any) -> str:
    """Stable hash of the source file for cache invalidation (B.2).

    Prefers the indexed sha256; falls back to a composite of identity + size +
    mtime when no hash is stored. Never reads file bytes here (NAS-cost aware).
    """
    stored = getattr(content_file, "hash_sha256", None)
    if stored:
        return str(stored)

    mtime = getattr(content_file, "file_mtime", None)
    parts = [
        str(getattr(content_file, "relative_path", "") or ""),
        str(getattr(content_file, "file_size_bytes", "") or ""),
        mtime.isoformat() if hasattr(mtime, "isoformat") else str(mtime or ""),
    ]
    digest = hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()
    return f"composite:{digest}"


def read_cache_segments(
    cache_dir: Path,
    expected_hash: str | None,
    ttl_minutes: int,
    now: datetime | None = None,
) -> list[dict[str, Any]] | None:
    """Return cached segments if fresh and matching, else None (cache miss).

    Miss conditions: missing files, stale source hash (B.2), or TTL expiry by
    last_access_at inactivity (B.3). On a hit, touches last_access_at.
    """
    meta_file = cache_dir / "meta.json"
    seg_file = cache_dir / "segments.json"
    if not meta_file.exists() or not seg_file.exists():
        return None

    try:
        meta = json.loads(meta_file.read_text(encoding="utf-8"))
    except Exception:
        return None

    # B.2: content-hash invalidation.
    if expected_hash and meta.get("source_content_hash") != expected_hash:
        return None

    now = now or datetime.now(UTC)

    # B.3: TTL by inactivity.
    last_dt = _parse_iso(meta.get("last_access_at"))
    if last_dt is None or now - last_dt > timedelta(minutes=ttl_minutes):
        return None

    try:
        segments = json.loads(seg_file.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(segments, list):
        return None

    # Touch last_access_at (best-effort; failure must not break retrieval).
    meta["last_access_at"] = now.isoformat()
    try:
        meta_file.write_text(
            json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    except Exception:
        pass

    return segments


def write_cache_segments(
    cache_dir: Path,
    segments: list[dict[str, Any]],
    source_content_hash: str,
    now: datetime | None = None,
) -> None:
    """Persist segments + meta for the transient cache."""
    now = now or datetime.now(UTC)
    cache_dir.mkdir(parents=True, exist_ok=True)
    (cache_dir / "segments.json").write_text(
        json.dumps(segments, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    meta = {
        "source_content_hash": source_content_hash,
        "created_at": now.isoformat(),
        "last_access_at": now.isoformat(),
    }
    (cache_dir / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def sweep_expired_conversation_caches(
    base: Path | None = None,
    ttl_minutes: int = DEFAULT_CONVERSATION_CACHE_TTL_MINUTES,
    now: datetime | None = None,
) -> int:
    """Delete cache dirs whose last_access_at exceeded the TTL (B.3 sweep).

    Pure best-effort cleanup; returns the count of removed directories. This is
    the seam a future background worker can call on a schedule.
    """
    root = base or CONVERSATION_CACHE_BASE
    if not root.exists():
        return 0

    now = now or datetime.now(UTC)
    removed = 0
    # Layout: <user_id>/<conversation_id>/<content_item_id>/meta.json
    for meta_file in root.glob("*/*/*/meta.json"):
        cache_dir = meta_file.parent
        last_dt: datetime | None = None
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            last_dt = _parse_iso(meta.get("last_access_at"))
        except Exception:
            last_dt = None

        if last_dt is None or now - last_dt > timedelta(minutes=ttl_minutes):
            try:
                shutil.rmtree(cache_dir)
                removed += 1
            except Exception:
                pass
    return removed


def _parse_iso(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except (ValueError, TypeError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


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
        user_mood: str | None = None,
        max_books: int = 15,
        max_chunks: int = 40,
        conversation_id: UUID | str | None = None,
    ) -> RetrievalContext:
        """Main retrieval entry for chat.

        Current implementation:
        - Always does personal Level 0 first (user's own artifacts, recent first).
        - Then coarse Level 1 via semantic.
        - Then basic on-demand ensure + fine chunk retrieval for top candidates.
        """
        hits: list[RetrievalHit] = []
        trace: dict[str, Any] = {
            "phase": "personal+coarse+fine",
            "personal_hits": 0,
            "coarse_hits": 0,
            "ondemand_books": 0,
            "fine_hits": 0,
            "query_len": len(query) if query else 0,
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
                    or (
                        f"Personal copy, {art.char_count} chars"
                        if art.char_count
                        else "Personal engagement"
                    )
                )
                snippet = snippet[:220] if isinstance(snippet, str) else str(snippet)[:220]

                last_accessed = (
                    art.last_accessed_at.isoformat()
                    if art.last_accessed_at
                    else None
                )
                locator = {
                    "type": "personal_artifact",
                    "artifact_id": str(art.id),
                    "last_accessed_at": last_accessed,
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
                personal_summary = (
                    f"Personal hits: {len(hits)} recent items "
                    "from user's library (priority)."
                )
            logger.debug(
                "conversational retrieval personal hits: %s for user %s",
                len(hits),
                user_id,
            )

        except Exception as exc:
            logger.exception("personal retrieval failed: %s", exc)
            trace["personal_error"] = str(exc)[:200]
            if self.db:
                self.db.rollback()

        # === Level 1: Coarse book-level semantic search (reuse semantic.py + pgvector) ===
        coarse_hits_added = 0
        try:
            if self.db and query:
                # Use existing semantic search (book-level vectors on content items)
                # Limit a bit higher then filter duplicates and merge
                sem_req_limit = min(max_books + 10, 30)
                payload = SemanticSearchRequest(query=query, limit=sem_req_limit)
                sem_results = semantic_service.semantic_search(self.db, payload)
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
            if self.db:
                self.db.rollback()

        # === Basic on-demand / chunk ensure hook (start of Level 2) ===
        # Triggered for "touched" books (top results or via tools).
        # For now: ensure search assets for books that have personal artifacts.
        ondemand_touched = 0
        top_book_ids = [h.content_item_id for h in hits[: min(5, len(hits))]]
        try:
            ondemand_touched = await self._ensure_chunks_for_books_async(
                user_id, top_book_ids
            )
        except Exception as exc:
            logger.exception("on-demand ensure failed: %s", exc)
            trace["ondemand_error"] = str(exc)[:200]
            if self.db:
                self.db.rollback()

        trace["ondemand_books"] = ondemand_touched
        trace["total_hits_before_fine"] = len(hits)

        # === Fine chunk retrieval for top candidates (Level 2) ===
        # For the top books (personal or coarse), ensure chunks and retrieve
        # relevant passages with locators (segmentIndex).
        fine_hits: list[RetrievalHit] = []
        try:
            candidate_book_ids = [h.content_item_id for h in hits[: min(max_books, len(hits))]]
            fine_hits = self._retrieve_fine_chunks_for_books(
                user_id, candidate_book_ids, query, max_chunks, conversation_id
            )
            # Append fine hits (they have more precise locators)
            hits.extend(fine_hits)
            trace["fine_hits"] = len(fine_hits)
        except Exception as exc:
            logger.exception("fine chunk retrieval failed: %s", exc)
            trace["fine_error"] = str(exc)[:200]
            if self.db:
                self.db.rollback()

        # Final note
        trace["note"] = "personal + coarse + fine chunks + on-demand ensure for touched books"

        return RetrievalContext(
            hits=hits,
            personal_context_summary=personal_summary,
            trace=trace,
        )

    async def retrieve_thematic_links(
        self,
        user_id: UUID,
        seed_book_ids: list[UUID],
        *,
        query: str | None = None,
        limit: int = 10,
    ) -> list[RetrievalHit]:
        """Find books thematically close to a seed set.

        Builds a synthetic query from the seed books' titles and summaries, then
        runs a coarse semantic search. Seed books themselves are excluded from
        results.
        """

        if not self.db or not seed_book_ids:
            return []

        try:
            seed_items = list(
                self.db.scalars(
                    select(ContentItem).where(ContentItem.id.in_(seed_book_ids))
                ).all()
            )
            if not seed_items:
                return []

            seed_texts = [
                " ".join(
                    filter(
                        None,
                        [item.title, item.summary, item.annotation, item.description],
                    )
                )
                for item in seed_items
            ]
            synthetic_query = " ".join(seed_texts[:5])
            if query:
                synthetic_query = f"{query} {synthetic_query}".strip()

            payload = SemanticSearchRequest(query=synthetic_query, limit=limit + len(seed_book_ids))
            sem_results = semantic_service.semantic_search(self.db, payload)
            seen_ids: set[UUID] = set(seed_book_ids)
            hits: list[RetrievalHit] = []
            for res in getattr(sem_results, "items", []) or []:
                cid = res.content_item_id
                if cid in seen_ids:
                    continue
                seen_ids.add(cid)
                hits.append(
                    RetrievalHit(
                        content_item_id=cid,
                        title=res.title or "Untitled",
                        snippet=res.snippet or (res.reason or "")[:220],
                        locator={"type": "thematic_link"},
                        score=getattr(res, "semantic_score", 0.5) or 0.5,
                        source="thematic",
                    )
                )
                if len(hits) >= limit:
                    break
            return hits
        except Exception as exc:
            logger.exception("thematic links retrieval failed: %s", exc)
            return []

    # --- Helpers for fine + on-demand ---

    MAX_FINE_EMBED_CANDIDATES = 120

    def retrieve_fine_chunks_for_books(
        self,
        user_id: UUID,
        book_ids: list[UUID],
        query: str,
        max_chunks: int,
        conversation_id: UUID | str | None = None,
    ) -> list[RetrievalHit]:
        """Public wrapper for retrieving fine passage hits across selected books."""
        return self._retrieve_fine_chunks_for_books(
            user_id, book_ids, query, max_chunks, conversation_id
        )

    async def retrieve_fine_chunks_for_books_async(
        self,
        user_id: UUID,
        book_ids: list[UUID],
        query: str,
        max_chunks: int,
        conversation_id: UUID | str | None = None,
    ) -> list[RetrievalHit]:
        """Async wrapper for retrieving fine passage hits across selected books."""
        return self._retrieve_fine_chunks_for_books(
            user_id, book_ids, query, max_chunks, conversation_id
        )

    @staticmethod
    def _prefilter_fine_segments(
        query: str,
        candidate_segments: list[tuple[UUID, dict, str]],
        limit: int,
    ) -> list[tuple[UUID, dict, str]]:
        if len(candidate_segments) <= limit:
            return candidate_segments

        from app.services.semantic import tokenize_text

        qtokens = set(tokenize_text(query))
        if not qtokens:
            return candidate_segments[:limit]

        ranked = sorted(
            enumerate(candidate_segments),
            key=lambda item: (
                len(qtokens.intersection(tokenize_text(item[1][2]))),
                -item[0],
            ),
            reverse=True,
        )
        return [entry for _, entry in ranked[:limit]]

    def _retrieve_fine_chunks_for_books(
        self,
        user_id: UUID,
        book_ids: list[UUID],
        query: str,
        max_chunks: int,
        conversation_id: UUID | str | None = None,
    ) -> list[RetrievalHit]:
        """For the given books, get relevant chunks/passages.

        Uses embedding-based scoring (B.1): embeds the query once and scores all
        candidate segments via cosine similarity. Falls back to lexical overlap
        when the embedding provider is unavailable (resilient path).
        """
        if not self.db or not book_ids or not query:
            return []

        scoped_book_ids = book_ids[:10]
        hits: list[RetrievalHit] = []

        # Batch load titles for better fine hits
        titles: dict[UUID, str] = {}
        try:
            items = (
                self.db.query(ContentItem)
                .filter(
                    ContentItem.id.in_(scoped_book_ids),
                    ContentItem.is_deleted.is_(False),
                )
                .all()
            )
            titles = {item.id: item.title or "Untitled" for item in items}
        except Exception:
            pass

        # Preload personal artifact existence in one query instead of per-segment DB lookups.
        personal_book_ids: set[UUID] = set()
        try:
            from app.models.user_content_artifact import UserContentArtifact

            rows = self.db.scalars(
                select(UserContentArtifact.content_item_id).where(
                    UserContentArtifact.user_id == user_id,
                    UserContentArtifact.content_item_id.in_(scoped_book_ids),
                    UserContentArtifact.status == "ready",
                )
            )
            personal_book_ids = {row for row in rows if row is not None}
        except Exception:
            personal_book_ids = {
                bid for bid in scoped_book_ids if self._has_personal_artifact(user_id, bid)
            }

        # Collect all segments across books with their metadata
        candidate_segments: list[tuple[UUID, dict, str]] = []  # (book_id, seg, text)
        for bid in scoped_book_ids:
            segments = self._get_search_segments(user_id, bid, conversation_id)
            if not segments:
                continue
            for seg in segments:
                text = seg.get("text") if isinstance(seg, dict) else str(seg)
                if isinstance(text, str) and text.strip():
                    candidate_segments.append((bid, seg, text))

        if not candidate_segments:
            return []

        candidate_segments = self._prefilter_fine_segments(
            query, candidate_segments, self.MAX_FINE_EMBED_CANDIDATES
        )

        # Batch scoring: embed query + all chunk texts together (one provider call)
        scores = self._batch_score_segments(query, [s[2] for s in candidate_segments])

        for idx, (bid, seg, text) in enumerate(candidate_segments):
            score = scores[idx]
            if score <= 0:
                continue

            if isinstance(seg, dict):
                locator = seg.get("locator", {})
            else:
                locator = {"segmentIndex": idx}
            locator = {**locator, "content_item_id": str(bid)}

            source = "fine" if bid in personal_book_ids else "ondemand-fine"
            hits.append(
                RetrievalHit(
                    content_item_id=bid,
                    title=titles.get(bid, "Untitled"),
                    snippet=text[:350],
                    locator=locator,
                    score=score,
                    source=source,
                )
            )

        hits.sort(key=lambda h: h.score, reverse=True)
        return hits[:max_chunks]

    def _batch_score_segments(
        self,
        query: str,
        texts: list[str],
    ) -> list[float]:
        """Score all candidate texts against query using batch embeddings.

        Embeds query + all texts in one call for efficiency. Falls back to
        per-text lexical scoring on failure.
        """
        from app.services.semantic import (
            build_embeddings,
            cosine_similarity,
            tokenize_text,
        )

        try:
            # Batch embed: [query, text_0, text_1, ...] in a single provider call
            all_texts = [query] + texts
            artifacts = build_embeddings(all_texts)
            if len(artifacts) == len(all_texts):
                query_vec = artifacts[0].vector
                scores: list[float] = []
                qtokens = set(tokenize_text(query))
                for i, text in enumerate(texts, start=1):
                    sim = cosine_similarity(query_vec, artifacts[i].vector)
                    # Slight lexical bonus for exact keyword overlap
                    if qtokens:
                        ttokens = set(tokenize_text(text))
                        lexical = len(qtokens.intersection(ttokens)) / len(qtokens)
                        sim += lexical * 0.1
                    scores.append(sim)
                return scores
        except Exception:
            pass

        # Fallback: pure lexical scoring
        scores = []
        qtokens = set(tokenize_text(query))
        for text in texts:
            if not qtokens:
                scores.append(0.0)
                continue
            ttokens = set(tokenize_text(text))
            overlap = len(qtokens.intersection(ttokens)) / len(qtokens)
            length_bonus = min(len(text) / 800.0, 0.3)
            scores.append(overlap + length_bonus)
        return scores

    def get_book_segments(
        self,
        user_id: UUID,
        content_item_id: UUID,
        conversation_id: UUID | str | None = None,
    ) -> list[dict[str, object]]:
        """Public wrapper returning personal-copy or on-demand segments for a single book."""
        return self._get_search_segments(user_id, content_item_id, conversation_id)

    def _get_search_segments(
        self,
        user_id: UUID,
        content_item_id: UUID,
        conversation_id: UUID | str | None = None,
    ) -> list[dict[str, object]]:
        """Return search segments for a book.

        Prefers user's personal copy segments. Falls back to on-demand extraction from storage root.
        """
        # Try personal first (for this user)
        try:
            artifact = get_personal_copy(self.db, user_id, content_item_id)
            if artifact:
                segs = read_personal_copy_search_segments(artifact)
                if segs:
                    return segs
        except Exception:
            pass

        # On-demand for this retrieval (unread book or no personal copy)
        return self._on_demand_extract_segments(user_id, content_item_id, conversation_id)

    def _on_demand_extract_segments(
        self,
        user_id: UUID,
        content_item_id: UUID,
        conversation_id: UUID | str | None = None,
    ) -> list[dict[str, object]]:
        """Materialize text + chunks for conversational use, with a transient cache.

        Cache layout (B.1-B.4): session-scoped directory with TTL eviction and
        content-hash invalidation. On a hit within TTL and matching source hash,
        returns cached segments. On a miss, extracts from the storage root, builds
        segments, and writes them to the cache. Does NOT create a permanent
        personal artifact (that is consent-based, see promote_to_personal).
        """
        item = self.db.get(ContentItem, content_item_id)
        if not item or getattr(item, "is_deleted", False):
            return []

        source_file = content_items_service.get_primary_file(item)
        if not source_file:
            return []

        ttl_minutes = self._cache_ttl_minutes()
        source_hash = compute_source_content_hash(source_file)
        cache_dir = conversation_cache_dir(user_id, content_item_id, conversation_id)

        # Cache hit (fresh + matching source hash).
        cached = read_cache_segments(cache_dir, source_hash, ttl_minutes)
        if cached is not None:
            logger.debug(
                "conversation cache hit for book %s user %s", content_item_id, user_id
            )
            return cached

        # Cache miss -> on-demand materialization.
        try:
            extracted = extract_text_on_demand(source_file)
            if not extracted or not getattr(extracted, "full_text", None):
                return []

            full_text = extracted.full_text
            segments = build_conversational_chunks(full_text)

            write_cache_segments(cache_dir, segments, source_hash)
            logger.info(
                "conversation on-demand materialized and cached book %s for user %s (%d segments)",
                content_item_id,
                user_id,
                len(segments),
            )
            return segments
        except Exception as exc:
            logger.debug("on-demand extract failed for %s: %s", content_item_id, exc)
            return []

    def _cache_ttl_minutes(self) -> int:
        """Resolve the transient-cache TTL from settings (B.3), with a safe default."""
        ttl = getattr(
            self.settings,
            "conversation_cache_ttl_minutes",
            DEFAULT_CONVERSATION_CACHE_TTL_MINUTES,
        )
        try:
            ttl = int(ttl)
        except (TypeError, ValueError):
            return DEFAULT_CONVERSATION_CACHE_TTL_MINUTES
        return ttl if ttl > 0 else DEFAULT_CONVERSATION_CACHE_TTL_MINUTES

    def _score_text_against_query(self, text: str, query: str) -> float:
        """Score a chunk against the query using embeddings with lexical fallback.

        Uses the same embedding provider as the semantic service (Ollama or local
        hash). Falls back to lexical overlap when embedding fails (resilient path).
        """
        try:
            from app.services.semantic import (
                build_embeddings,
                cosine_similarity,
                tokenize_text,
            )

            artifacts = build_embeddings([query, text])
            if len(artifacts) == 2:
                score = cosine_similarity(artifacts[0].vector, artifacts[1].vector)
                # Slight lexical bonus to reward exact keyword matches
                qtokens = set(tokenize_text(query))
                ttokens = set(tokenize_text(text))
                if qtokens:
                    lexical = len(qtokens.intersection(ttokens)) / len(qtokens)
                    score += lexical * 0.1
                return score
        except Exception:
            pass

        # Fallback: pure lexical scoring (same as before)
        try:
            from app.services.semantic import tokenize_text

            qtokens = set(tokenize_text(query))
            ttokens = set(tokenize_text(text))
            if not qtokens:
                return 0.0
            overlap = len(qtokens.intersection(ttokens)) / len(qtokens)
            length_bonus = min(len(text) / 800.0, 0.3)
            return overlap + length_bonus
        except Exception:
            return 0.5 if query.lower() in text.lower() else 0.0

    def _has_personal_artifact(self, user_id: UUID, content_item_id: UUID) -> bool:
        try:
            artifact = get_personal_copy(self.db, user_id, content_item_id)
            return artifact is not None and artifact.status == "ready"
        except Exception:
            return False

    def _ensure_chunks_for_books(self, user_id: UUID, book_ids: list[UUID]) -> int:
        """Ensure conversation-usable chunks exist for the given books (sync wrapper).

        For parallel execution use :meth:`_ensure_chunks_for_books_async`.
        """

        import asyncio

        return asyncio.run(self._ensure_chunks_for_books_async(user_id, book_ids))

    async def _ensure_chunks_for_books_async(
        self, user_id: UUID, book_ids: list[UUID]
    ) -> int:
        """Ensure conversation-usable chunks exist for the given books in parallel.

        Uses asyncio.gather so on-demand materialization / asset checks for
        independent books run concurrently. This is the default path from
        :meth:`retrieve_context`.
        """

        if self.db is None or not book_ids:
            return 0

        import asyncio
        from datetime import UTC, datetime
        from pathlib import Path

        from app.services import personal_content as pc

        def _now() -> datetime:
            return datetime.now(UTC)

        pending_artifacts: list[tuple[UUID, Any]] = []
        for bid in book_ids:
            try:
                artifact = pc.get_personal_copy(self.db, user_id, bid)
            except Exception as ex:
                logger.debug("ensure chunks skip for %s: %s", bid, ex)
                continue
            pending_artifacts.append((bid, artifact))

        async def _ensure_one(bid: UUID, artifact: Any) -> tuple[Any | None, int]:
            try:
                if (
                    artifact
                    and artifact.status == "ready"
                    and artifact.search_segment_count > 0
                ):
                    return None, 1

                if artifact:
                    # CPU-bound asset build; run in thread to avoid blocking event loop.
                    def _build_assets() -> None:
                        pc.ensure_search_personal_copy_assets(
                            Path(artifact.storage_path),
                            pc.read_personal_copy_text(artifact) or "",
                        )

                    await asyncio.to_thread(_build_assets)
                    return artifact, 1

                logger.info(
                    "on-demand materialization intent for unread book %s",
                    bid,
                )
                return None, 1
            except Exception as ex:
                logger.debug("ensure chunks skip for %s: %s", bid, ex)
                return None, 0

        results = await asyncio.gather(
            *(_ensure_one(bid, artifact) for bid, artifact in pending_artifacts)
        )
        updated_artifacts = [art for art, _ in results if art is not None]
        if updated_artifacts:
            now = _now()
            for artifact in updated_artifacts:
                artifact.last_accessed_at = now
            self.db.commit()
        return sum(count for _, count in results)

    async def promote_to_personal(
        self,
        user_id: UUID,
        content_item_id: UUID,
        conversation_id: UUID | str | None = None,
    ) -> bool:
        """Promote a conversation-cached book to permanent personal artifact.

        If conv cache exists and no personal artifact yet, create a basic
        UserContentArtifact entry and ensure search segments are available in
        personal storage (reuses personal_content logic where possible).
        This makes the on-demand materialization permanent for the user.
        """
        import shutil
        from pathlib import Path

        from app.models.user_content_artifact import UserContentArtifact
        from app.services import personal_content as pc

        cache_dir = conversation_cache_dir(user_id, content_item_id, conversation_id)
        segments_file = cache_dir / "segments.json"

        if not segments_file.exists():
            return False

        existing = pc.get_personal_copy(self.db, user_id, content_item_id)
        if existing and existing.status == "ready":
            return True  # already personal

        try:
            # Load segments from conv cache (explicit consent path -> permanent).
            segments = json.loads(segments_file.read_text(encoding="utf-8"))
            if not isinstance(segments, list) or not segments:
                return False

            item = self.db.get(ContentItem, content_item_id)
            if not item:
                return False

            # Create minimal personal artifact from the conversation cache.
            # For simplicity storage points to the cache dir; a real implementation
            # would copy full text + segments to proper personal storage.
            personal_storage = (
                Path("data/personal-copies") / str(user_id) / str(content_item_id)
            )
            personal_storage.mkdir(parents=True, exist_ok=True)
            search_dest = personal_storage / "search.json"
            if not search_dest.exists():
                shutil.copy2(segments_file, search_dest)

            # Create artifact record
            artifact = UserContentArtifact(
                user_id=user_id,
                content_item_id=content_item_id,
                storage_path=str(
                    personal_storage / "content.txt"
                ),  # placeholder; real copy would go here
                status="ready",
                char_count=sum(len(s.get("text", "")) for s in segments),
                search_segment_count=len(segments),
            )
            self.db.add(artifact)
            self.db.commit()
            self.db.refresh(artifact)

            # Ensure rich/search assets using the segments we have.
            full_text = "\n\n".join(s.get("text", "") for s in segments)
            pc.ensure_search_personal_copy_assets(personal_storage, full_text)

            logger.info(
                "promoted book %s to personal for user %s",
                content_item_id,
                user_id,
            )
            return True
        except Exception as exc:
            logger.exception("promote to personal failed: %s", exc)
            self.db.rollback()
            return False
