"""Selective precompute for a user's personal canon (spec 022, Phase 3, Stage 3).

Builds durable conversation caches and topic clusters for the small set of books
a user actually engages with. This is consent-based/lazy: it only runs for books
that are already personal artifacts or frequently referenced in notes, and is
intended to be triggered by a background worker or admin task, not on every turn.

Output layout (per user):
    data/conversation-precompute/<user_id>/
        canon.json          -> list of canon content_item_ids + metadata
        clusters.json       -> topic clusters (centroid + segment references)
        precompute.log      -> last run summary
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact
from app.models.user_note import UserNote
from app.services.conversational.retrieval_service import ConversationalRetrievalService
from app.services.semantic import build_embeddings, cosine_similarity

logger = logging.getLogger(__name__)

DEFAULT_PRECOMPUTE_DIR = Path("data/conversation-precompute")
DEFAULT_MAX_BOOKS = 20
DEFAULT_SIMILARITY_THRESHOLD = 0.72
DEFAULT_MAX_SEGMENTS_PER_BOOK = 200


@dataclass
class PrecomputeResult:
    """Summary of a canon precompute run."""

    user_id: UUID
    canon_book_ids: list[UUID] = field(default_factory=list)
    segments_indexed: int = 0
    clusters_found: int = 0
    duration_s: float = 0.0
    errors: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "user_id": str(self.user_id),
            "canon_book_ids": [str(bid) for bid in self.canon_book_ids],
            "segments_indexed": self.segments_indexed,
            "clusters_found": self.clusters_found,
            "duration_s": round(self.duration_s, 3),
            "errors": self.errors,
        }


def _precompute_dir(user_id: UUID) -> Path:
    settings = get_settings()
    base = Path(
        getattr(settings, "conversation_precompute_dir", "")
        or str(DEFAULT_PRECOMPUTE_DIR)
    )
    return base / str(user_id)


def build_user_canon(
    db: Any,
    user_id: UUID,
    *,
    max_books: int = DEFAULT_MAX_BOOKS,
) -> list[UUID]:
    """Return the small set of books that constitute a user's personal canon.

    Sources (in priority order):
    1. Personal artifacts (UserContentArtifact) by recency.
    2. Books referenced in user notes.
    3. Deduplicated and capped at ``max_books``.
    """

    canon: set[UUID] = set()

    # 1. Recent personal artifacts
    stmt = (
        select(UserContentArtifact)
        .where(UserContentArtifact.user_id == user_id)
        .options(selectinload(UserContentArtifact.content_item))
        .order_by(UserContentArtifact.last_accessed_at.desc())
        .limit(max_books)
    )
    for artifact in db.scalars(stmt).all():
        item = artifact.content_item
        if item and not item.is_deleted:
            canon.add(item.id)

    # 2. Books referenced in notes (kept as fallback/augmentation)
    note_stmt = (
        select(UserNote)
        .where(UserNote.user_id == user_id)
        .order_by(UserNote.created_at.desc())
        .limit(max_books)
    )
    for note in db.scalars(note_stmt).all():
        if note.content_item_id and note.content_item_id not in canon:
            item = db.get(ContentItem, note.content_item_id)
            if item and not item.is_deleted:
                canon.add(item.id)

    return list(canon)[:max_books]


def _load_segments_for_book(
    retrieval: ConversationalRetrievalService,
    user_id: UUID,
    content_item_id: UUID,
) -> list[dict[str, Any]]:
    """Load conversation-usable segments for one canon book.

    Uses the same on-demand + personal-copy path as normal retrieval, but without
    binding to a single conversation. Segments are capped to keep precompute bounded.
    """

    try:
        segs = retrieval._get_search_segments(user_id, content_item_id)
        return [dict(s) for s in segs[:DEFAULT_MAX_SEGMENTS_PER_BOOK]]
    except Exception as exc:
        logger.exception("precompute segments failed for book %s: %s", content_item_id, exc)
        return []


def _cluster_segments(
    segments: list[dict[str, Any]],
    threshold: float = DEFAULT_SIMILARITY_THRESHOLD,
) -> list[dict[str, Any]]:
    """Build topic clusters from segment embeddings via connected components.

    Simple, deterministic, no external ML libraries. Two segments belong to the same
    cluster if their cosine similarity is above ``threshold`` or if they are linked
    through a chain of such edges.
    """

    if not segments:
        return []

    texts = [str(s.get("text", "")) for s in segments]
    try:
        artifacts = build_embeddings(texts)
    except Exception as exc:
        logger.exception("precompute embeddings failed: %s", exc)
        return []

    if len(artifacts) != len(segments):
        return []

    vectors = [a.vector for a in artifacts]
    n = len(segments)

    # Union-find
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x: int, y: int) -> None:
        rx, ry = find(x), find(y)
        if rx != ry:
            parent[ry] = rx

    # Link similar segments (upper triangle only)
    for i in range(n):
        for j in range(i + 1, n):
            if cosine_similarity(vectors[i], vectors[j]) >= threshold:
                union(i, j)

    groups: dict[int, list[int]] = {}
    for idx in range(n):
        root = find(idx)
        groups.setdefault(root, []).append(idx)

    clusters: list[dict[str, Any]] = []
    for root, indices in groups.items():
        if len(indices) < 2:
            # Single-segment clusters are too noisy to surface as topics.
            continue
        # Centroid = average of member vectors
        dim = len(vectors[0])
        centroid = [0.0] * dim
        for idx in indices:
            for d in range(dim):
                centroid[d] += vectors[idx][d]
        centroid = [c / len(indices) for c in centroid]
        clusters.append(
            {
                "cluster_id": root,
                "size": len(indices),
                "centroid": centroid,
                "segment_refs": [
                    {
                        "content_item_id": str(segments[idx].get("content_item_id", "")),
                        "segment_index": segments[idx].get("locator", {}).get("segmentIndex"),
                        "snippet": texts[idx][:200],
                    }
                    for idx in indices
                ],
            }
        )

    # Sort by size descending
    clusters.sort(key=lambda c: c["size"], reverse=True)
    return clusters


def precompute_user_canon(
    db: Any,
    user_id: UUID,
    *,
    max_books: int = DEFAULT_MAX_BOOKS,
    similarity_threshold: float = DEFAULT_SIMILARITY_THRESHOLD,
) -> PrecomputeResult:
    """Run Stage 3 precompute for one user.

    This is the public entrypoint intended for a worker or admin CLI.
    """

    import time

    start = time.perf_counter()
    result = PrecomputeResult(user_id=user_id)

    settings = get_settings()
    retrieval = ConversationalRetrievalService(db, settings)

    try:
        canon = build_user_canon(db, user_id, max_books=max_books)
        result.canon_book_ids = canon
        logger.info("precompute canon for user %s: %s books", user_id, len(canon))

        all_segments: list[dict[str, Any]] = []
        for book_id in canon:
            segs = _load_segments_for_book(retrieval, user_id, book_id)
            # Tag each segment with its book id for cluster refs.
            for seg in segs:
                seg["content_item_id"] = book_id
            all_segments.extend(segs)

        result.segments_indexed = len(all_segments)
        logger.info(
            "precompute indexed %s segments for user %s",
            len(all_segments),
            user_id,
        )

        clusters = _cluster_segments(all_segments, threshold=similarity_threshold)
        result.clusters_found = len(clusters)

        # Persist
        out_dir = _precompute_dir(user_id)
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "canon.json").write_text(
            json.dumps(
                {
                    "user_id": str(user_id),
                    "book_ids": [str(bid) for bid in canon],
                    "segment_count": len(all_segments),
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        (out_dir / "clusters.json").write_text(
            json.dumps(
                {
                    "user_id": str(user_id),
                    "cluster_count": len(clusters),
                    "threshold": similarity_threshold,
                    "clusters": clusters,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        result.duration_s = time.perf_counter() - start
        (out_dir / "precompute.log").write_text(
            json.dumps(result.to_dict(), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        logger.info(
            "precompute finished for user %s: %s clusters in %.3fs",
            user_id,
            len(clusters),
            result.duration_s,
        )
    except Exception as exc:
        logger.exception("precompute failed for user %s: %s", user_id, exc)
        result.errors.append(str(exc)[:500])

    return result
