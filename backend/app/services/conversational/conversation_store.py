"""Server-authoritative conversation memory store (spec 022, A.3 + C.1).

Persists chat threads and turns in PostgreSQL and provides the bounded
recall used per turn:

- **Recency (C.1):** last N turns verbatim, ordered by ``created_at``.
- **Semantic (C.1):** top-K most similar past turns via native pgvector
  (``embedding <=> query`` cosine distance), user-scoped, excluding turns
  already in the recency window.

Semantic recall runs only on PostgreSQL (``should_use_native_pgvector``); on
SQLite (unit tests) embeddings are skipped and recall falls back to recency
only. Vectors are written to ``conversation_turn_embeddings`` (migration-only
table, mirroring ``chunk_embeddings``) — never computed in Python at query time.

Privacy: callers must pass already-bounded text. Traces persisted to
``tool_trace`` are sanitized to counts/ids only (no aggregated personal text).
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.models.conversation import Conversation, ConversationTurn
from app.services import semantic as semantic_service

logger = logging.getLogger(__name__)

RECENCY_WINDOW = 8
SEMANTIC_TOP_K = 5


class ConversationRewindError(ValueError):
    """Last turns cannot be replaced (wrong shape or missing conversation)."""

# tool_trace keys that are safe to persist (counts/ids/flags only — never
# aggregated user text such as personal_summary). See data-model.md.
_SAFE_TRACE_KEYS = frozenset(
    {
        "phase",
        "provider",
        "model",
        "retrieval_used",
        "memory_used",
        "memory_turns",
        "context_trimmed_hits",
        "context_trimmed_history",
        "cost_estimate",
        "tool_calls",
        "tool_names",
    }
)


def _to_pgvector_literal(vector: list[float]) -> str:
    return "[" + ",".join(repr(float(v)) for v in vector) + "]"


def sanitize_tool_trace(trace: dict[str, Any] | None) -> dict[str, Any] | None:
    """Keep only non-text observability fields from a retrieval/tool trace."""
    if not isinstance(trace, dict):
        return None
    safe: dict[str, Any] = {}
    for key in _SAFE_TRACE_KEYS:
        if key in trace:
            value = trace[key]
            if isinstance(value, (int, float, bool)) or value is None:
                safe[key] = value
            elif isinstance(value, str) and len(value) <= 64:
                safe[key] = value
            elif isinstance(value, list):
                safe[key] = [v for v in value if isinstance(v, (str, int)) and len(str(v)) <= 64]
    return safe or None


def get_or_create_active_conversation(
    db: Session,
    user_id: UUID,
    conversation_id: UUID | None = None,
    content_item_id: UUID | None = None,
) -> Conversation:
    """Resolve a user's conversation by id, or create a fresh active thread.

    If ``conversation_id`` is given it must belong to ``user_id`` (else a new
    conversation is created — never another user's thread, A.1).
    """
    try:
        if conversation_id is not None:
            existing = db.scalars(
                select(Conversation).where(
                    Conversation.id == conversation_id,
                    Conversation.user_id == user_id,
                )
            ).first()
            if existing is not None:
                return existing

        conversation = Conversation(user_id=user_id, content_item_id=content_item_id)
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return conversation
    except Exception as exc:
        db.rollback()
        logger.exception("Failed to get or create active conversation, rolling back: %s", exc)
        raise


def load_recent_turns(
    db: Session,
    conversation_id: UUID,
    user_id: UUID,
    limit: int = RECENCY_WINDOW,
) -> list[ConversationTurn]:
    """Most recent turns for a thread (chronological order), user-scoped."""
    rows = db.scalars(
        select(ConversationTurn)
        .where(
            ConversationTurn.conversation_id == conversation_id,
            ConversationTurn.user_id == user_id,
        )
        .order_by(ConversationTurn.created_at.desc())
        .limit(limit)
    ).all()
    return list(reversed(rows))


def count_conversations(db: Session, user_id: UUID) -> int:
    """Total non-archived conversations for a user (for pagination)."""
    return db.scalar(
        select(func.count())
        .select_from(Conversation)
        .where(
            Conversation.user_id == user_id,
            Conversation.is_archived.is_(False),
        )
    ) or 0


def list_conversations(
    db: Session,
    user_id: UUID,
    limit: int = 20,
    offset: int = 0,
) -> list[tuple[Conversation, int]]:
    """A user's threads, most recently active first, with turn counts.

    Bounded by ``limit``/``offset`` (A.1 user-scoped). Returns ``(conversation,
    turn_count)`` pairs so the list view can render without loading turns.
    """
    turn_count = (
        select(
            ConversationTurn.conversation_id.label("conversation_id"),
            func.count(ConversationTurn.id).label("turn_count"),
        )
        .where(ConversationTurn.user_id == user_id)
        .group_by(ConversationTurn.conversation_id)
        .subquery()
    )
    rows = db.execute(
        select(Conversation, func.coalesce(turn_count.c.turn_count, 0))
        .outerjoin(turn_count, turn_count.c.conversation_id == Conversation.id)
        .where(
            Conversation.user_id == user_id,
            Conversation.is_archived.is_(False),
        )
        .order_by(Conversation.last_activity_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return [(conversation, int(count)) for conversation, count in rows]


def load_conversation(
    db: Session,
    user_id: UUID,
    conversation_id: UUID,
) -> Conversation | None:
    """Resolve a single thread, user-scoped (A.1). None if not owned/found."""
    return db.scalars(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    ).first()


def load_turns(
    db: Session,
    conversation_id: UUID,
    user_id: UUID,
    limit: int,
    offset: int = 0,
) -> list[ConversationTurn]:
    """All turns of a thread in chronological order, bounded + user-scoped."""
    rows = db.scalars(
        select(ConversationTurn)
        .where(
            ConversationTurn.conversation_id == conversation_id,
            ConversationTurn.user_id == user_id,
        )
        .order_by(ConversationTurn.created_at.asc())
        .limit(limit)
        .offset(offset)
    ).all()
    return list(rows)


def count_turns(db: Session, conversation_id: UUID, user_id: UUID) -> int:
    """Total turns in a thread (for pagination), user-scoped."""
    return db.scalar(
        select(func.count())
        .select_from(ConversationTurn)
        .where(
            ConversationTurn.conversation_id == conversation_id,
            ConversationTurn.user_id == user_id,
        )
    ) or 0


def append_turn(
    db: Session,
    conversation: Conversation,
    role: str,
    content: str,
    tool_trace: dict[str, Any] | None = None,
    sources: list[dict[str, Any]] | None = None,
) -> ConversationTurn:
    """Persist one turn and (on PostgreSQL) its embedding for semantic recall."""
    try:
        now = datetime.now(UTC)
        activity = conversation.last_activity_at
        if activity is not None:
            if activity.tzinfo is None:
                activity = activity.replace(tzinfo=UTC)
            if now <= activity:
                now = activity + timedelta(microseconds=1)
        turn = ConversationTurn(
            conversation_id=conversation.id,
            user_id=conversation.user_id,
            role=role,
            content=content,
            tool_trace=sanitize_tool_trace(tool_trace),
            sources=sources,
            created_at=now,
        )
        db.add(turn)
        # Bump thread activity for recency ordering / future proactivity hooks.
        conversation.last_activity_at = now
        db.commit()
        db.refresh(turn)
    except Exception as exc:
        db.rollback()
        logger.exception("Failed to append turn, rolling back: %s", exc)
        raise

    _maybe_store_embedding(db, turn, content)
    return turn


def rewind_last_turns(
    db: Session,
    conversation_id: UUID,
    user_id: UUID,
    roles: tuple[str, ...],
    *,
    commit: bool = True,
) -> None:
    """Delete the newest turns if they match ``roles`` (newest first).

    Embeddings cascade on PostgreSQL. Callers must rewind before generating a
    replacement answer so recency/semantic recall do not see the discarded turn.
    ``commit=False`` only validates the shape (used by the HTTP layer for 409).
    """
    if not roles:
        raise ConversationRewindError("rewind roles must not be empty")

    recent = db.scalars(
        select(ConversationTurn)
        .where(
            ConversationTurn.conversation_id == conversation_id,
            ConversationTurn.user_id == user_id,
        )
        .order_by(ConversationTurn.created_at.desc(), ConversationTurn.id.desc())
        .limit(len(roles))
    ).all()
    if len(recent) < len(roles):
        raise ConversationRewindError("not enough turns to replace")
    for turn, expected_role in zip(recent, roles, strict=True):
        if turn.role != expected_role:
            raise ConversationRewindError("last turns do not match replace mode")

    if not commit:
        return

    try:
        for turn in recent:
            db.delete(turn)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.exception("Failed to rewind turns, rolling back: %s", exc)
        raise


def _maybe_store_embedding(db: Session, turn: ConversationTurn, content: str) -> None:
    """Embed + persist the turn vector when native pgvector is available."""
    if not semantic_service.should_use_native_pgvector(db):
        return
    try:
        artifact = semantic_service.build_embeddings([content])[0]
        db.execute(
            text(
                "INSERT INTO conversation_turn_embeddings "
                "(turn_id, user_id, model_name, embedding) "
                "VALUES (:turn_id, :user_id, :model_name, CAST(:embedding AS vector))"
            ),
            {
                "turn_id": turn.id,
                "user_id": turn.user_id,
                "model_name": artifact.model_name,
                "embedding": _to_pgvector_literal(artifact.vector),
            },
        )
        db.commit()
    except Exception as exc:  # best-effort: recall degrades to recency only
        db.rollback()
        logger.warning("conversation turn embedding skipped: %s", exc)


def semantic_recall(
    db: Session,
    user_id: UUID,
    conversation_id: UUID,
    query: str,
    top_k: int = SEMANTIC_TOP_K,
    exclude_turn_ids: list[UUID] | None = None,
) -> list[ConversationTurn]:
    """Top-K semantically similar past turns via native pgvector (C.1).

    PostgreSQL only. Returns an empty list off PostgreSQL or on any failure —
    callers must always combine this with recency so recall never depends
    solely on the vector path.
    """
    if not query or not semantic_service.should_use_native_pgvector(db):
        return []

    try:
        artifact = semantic_service.build_embeddings([query])[0]
    except Exception as exc:
        logger.warning("conversation recall embedding failed: %s", exc)
        return []

    exclude = [str(t) for t in (exclude_turn_ids or [])]
    sql = text(
        """
        SELECT cte.turn_id
        FROM conversation_turn_embeddings cte
        JOIN conversation_turns t ON t.id = cte.turn_id
        WHERE cte.user_id = :user_id
          AND t.conversation_id = :conversation_id
          AND (:has_excludes = false OR cte.turn_id != ALL(CAST(:exclude_ids AS uuid[])))
        ORDER BY cte.embedding <=> CAST(:query_embedding AS vector)
        LIMIT :top_k
        """
    )
    try:
        rows = db.execute(
            sql,
            {
                "user_id": user_id,
                "conversation_id": conversation_id,
                "has_excludes": bool(exclude),
                "exclude_ids": exclude,
                "query_embedding": _to_pgvector_literal(artifact.vector),
                "top_k": top_k,
            },
        ).all()
    except Exception as exc:
        db.rollback()
        logger.warning("conversation semantic recall query failed: %s", exc)
        return []

    turn_ids = [row[0] for row in rows]
    if not turn_ids:
        return []

    turns = db.scalars(
        select(ConversationTurn).where(
            ConversationTurn.id.in_(turn_ids),
            ConversationTurn.user_id == user_id,
        )
    ).all()
    by_id = {turn.id: turn for turn in turns}
    return [by_id[tid] for tid in turn_ids if tid in by_id]


def delete_conversation(db: Session, user_id: UUID, conversation_id: UUID) -> bool:
    """Delete a user's conversation (cascades turns + embeddings). User-scoped."""
    conversation = db.scalars(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    ).first()
    if conversation is None:
        return False
    db.delete(conversation)
    db.commit()
    return True
