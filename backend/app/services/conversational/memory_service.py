"""Memory service for conversational companion.

Handles:
- Injection of personal context (notes, highlights, reading history) as highest priority.
- Server-authoritative conversation history (recency + semantic recall) via the
  PostgreSQL-backed conversation store (spec 022, A.3 / C.1).
- Long-term user profile building and persistence (C.3).

See /conversational-memory skill and plan.md Phase 3 (advanced memory layer).

Implements Level 0 personal context plus a thin facade over ``conversation_store``
for thread persistence and bounded recall.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.conversation import Conversation, ConversationTurn
from app.models.user_content_artifact import UserContentArtifact
from app.models.user_note import UserNote
from app.models.user_profile import UserProfile
from app.services.conversational import conversation_store

logger = logging.getLogger(__name__)


@dataclass
class PersonalContext:
    summary: str
    key_notes: list[str]
    recent_books: list[str]
    trace: dict[str, Any] | None = None


class MemoryService:
    """Provides personal memory signals for the companion (highest priority)."""

    def __init__(self, db: Any) -> None:
        self.db = db

    async def get_personal_context(self, user_id: UUID) -> PersonalContext:
        """Highest priority signal for every chat turn.

        Currently fetches recent personal library items (artifacts) the user has engaged with.
        In future: also explicit notes, highlights, lyceum trail, reader states.
        """
        if self.db is None:
            return PersonalContext(
                summary="No DB available for personal memory.",
                key_notes=[],
                recent_books=[],
                trace={"phase": "no-db"},
            )

        # Fetch recent personal artifacts + their content items (personal Level 0)
        stmt = (
            select(UserContentArtifact)
            .where(UserContentArtifact.user_id == user_id)
            .options(selectinload(UserContentArtifact.content_item))
            .order_by(UserContentArtifact.last_accessed_at.desc())
            .limit(8)
        )
        artifacts = list(self.db.scalars(stmt).all())

        recent_books: list[str] = []
        snippets: list[str] = []
        for art in artifacts:
            item = art.content_item
            if item:
                title = item.title or "Untitled"
                recent_books.append(title)
                snip = item.summary or item.annotation or item.description or ""
                if snip:
                    snippets.append(f"{title}: {snip[:180]}")

        if recent_books:
            summary = (
                "Пользователь имеет в личной библиотеке и недавно взаимодействовал "
                "со следующими книгами (высший приоритет для ответов): "
                + "; ".join(recent_books[:5])
                + "."
            )
            if snippets:
                summary += " Ключевые фрагменты: " + " | ".join(snippets[:3])
        else:
            summary = "У пользователя пока нет записей в личной библиотеке (или они не загружены)."

        trace = {
            "phase": "personal-artifacts",
            "num_artifacts": len(artifacts),
            "recent_titles": recent_books[:5],
        }

        # Explicit notes / highlights (A.2) — highest-signal personal annotations.
        note_rows = list(
            self.db.scalars(
                select(UserNote)
                .where(UserNote.user_id == user_id)
                .order_by(UserNote.created_at.desc())
                .limit(8)
            ).all()
        )
        key_notes: list[str] = []
        for note in note_rows:
            body = (note.body or "").strip()
            if not body:
                continue
            prefix = "Выделение" if note.kind == "highlight" else "Заметка"
            key_notes.append(f"{prefix}: {body[:200]}")
        trace["num_notes"] = len(key_notes)

        return PersonalContext(
            summary=summary,
            key_notes=key_notes,
            recent_books=recent_books,
            trace=trace,
        )

    # === Server-authoritative conversation history (spec 022, A.3 / C.1) ===

    def get_or_create_conversation(
        self,
        user_id: UUID,
        conversation_id: UUID | None = None,
        content_item_id: UUID | None = None,
    ) -> Conversation:
        """Resolve a user's thread by id, or create a fresh one (user-scoped)."""
        return conversation_store.get_or_create_active_conversation(
            self.db, user_id, conversation_id=conversation_id, content_item_id=content_item_id
        )

    def load_conversation(
        self, user_id: UUID, conversation_id: UUID
    ) -> Conversation | None:
        """Resolve an existing owned thread, or None (never creates)."""
        return conversation_store.load_conversation(self.db, user_id, conversation_id)

    def get_recent_turns(
        self, conversation: Conversation, limit: int = conversation_store.RECENCY_WINDOW
    ) -> list[ConversationTurn]:
        """Recency window: last ``limit`` turns verbatim (chronological)."""
        return conversation_store.load_recent_turns(
            self.db, conversation.id, conversation.user_id, limit=limit
        )

    def get_semantic_recall(
        self,
        conversation: Conversation,
        query: str,
        top_k: int = conversation_store.SEMANTIC_TOP_K,
        exclude_turn_ids: list[UUID] | None = None,
    ) -> list[ConversationTurn]:
        """Top-K semantically similar past turns (native pgvector; PG only)."""
        return conversation_store.semantic_recall(
            self.db,
            conversation.user_id,
            conversation.id,
            query,
            top_k=top_k,
            exclude_turn_ids=exclude_turn_ids,
        )

    def append_turn(
        self,
        conversation: Conversation,
        role: str,
        content: str,
        tool_trace: dict[str, Any] | None = None,
        sources: list[dict[str, Any]] | None = None,
    ) -> ConversationTurn:
        """Persist one turn (and its embedding on PostgreSQL)."""
        return conversation_store.append_turn(
            self.db, conversation, role, content, tool_trace=tool_trace, sources=sources
        )

    def rewind_last_turns(
        self,
        conversation: Conversation,
        roles: tuple[str, ...],
    ) -> None:
        """Drop the newest matching turns before a regenerate/edit."""
        conversation_store.rewind_last_turns(
            self.db, conversation.id, conversation.user_id, roles
        )

    # === Long-term user profile (C.3) ===

    # Stale threshold: rebuild the profile if it hasn't been updated in this many hours.
    _PROFILE_STALE_HOURS = 24

    def get_user_profile(self, user_id: UUID) -> dict[str, Any]:
        """Load the persisted user profile (C.3), or return empty if none."""
        if self.db is None:
            return {}
        try:
            row = self.db.scalars(
                select(UserProfile).where(UserProfile.user_id == user_id)
            ).first()
            return row.profile_json if row else {}
        except Exception as exc:
            logger.exception("get_user_profile failed, rolling back: %s", exc)
            self.db.rollback()
            return {}

    def rebuild_user_profile(self, user_id: UUID) -> dict[str, Any]:
        """Rebuild and persist the user profile from current signals.

        Extracts recurring themes, preferred genres/languages, engagement counts,
        and top authors from the user's artifacts and notes. The result is a
        structured dict (never raw user text) safe to include in system prompts.
        """
        if self.db is None:
            return {}

        # Gather engagement signals
        artifacts = list(
            self.db.scalars(
                select(UserContentArtifact)
                .where(UserContentArtifact.user_id == user_id)
                .options(selectinload(UserContentArtifact.content_item))
                .order_by(UserContentArtifact.last_accessed_at.desc())
                .limit(50)
            ).all()
        )
        notes = list(
            self.db.scalars(
                select(UserNote)
                .where(UserNote.user_id == user_id)
                .order_by(UserNote.created_at.desc())
                .limit(50)
            ).all()
        )

        # Derive signals
        languages: dict[str, int] = {}
        authors: dict[str, int] = {}
        titles: list[str] = []

        for art in artifacts:
            item = art.content_item
            if not item or item.is_deleted:
                continue
            if item.title:
                titles.append(item.title)
            if item.language:
                languages[item.language] = languages.get(item.language, 0) + 1
            # Extract authors from searchable_metadata_text if available
            meta = item.searchable_metadata_text or ""
            if "author:" in meta.lower():
                for part in meta.split("\n"):
                    if part.lower().startswith("author:"):
                        author = part.split(":", 1)[1].strip()
                        if author:
                            authors[author] = authors.get(author, 0) + 1

        note_themes: list[str] = []
        for note in notes[:20]:
            body = (note.body or "").strip()
            if body and len(body) > 10:
                # Take first sentence as a theme hint (never full text)
                first_sentence = body.split(".")[0][:80]
                note_themes.append(first_sentence)

        profile: dict[str, Any] = {
            "total_artifacts": len(artifacts),
            "total_notes": len(notes),
            "top_languages": sorted(languages, key=languages.get, reverse=True)[:5],
            "top_authors": sorted(authors, key=authors.get, reverse=True)[:10],
            "recent_titles": titles[:10],
            "note_theme_hints": note_themes[:5],
        }

        # Persist
        try:
            existing = self.db.scalars(
                select(UserProfile).where(UserProfile.user_id == user_id)
            ).first()
            if existing:
                existing.profile_json = profile
                existing.updated_at = datetime.now(UTC)
            else:
                self.db.add(
                    UserProfile(user_id=user_id, profile_json=profile)
                )
            self.db.commit()
        except Exception:
            logger.exception("user profile persist failed")
            self.db.rollback()

        return profile

    def ensure_fresh_profile(self, user_id: UUID) -> dict[str, Any]:
        """Return profile, rebuilding if stale or missing (lazy refresh)."""
        if self.db is None:
            return {}
        try:
            row = self.db.scalars(
                select(UserProfile).where(UserProfile.user_id == user_id)
            ).first()
            if row:
                age_hours = (
                    datetime.now(UTC) - row.updated_at.replace(tzinfo=UTC)
                ).total_seconds() / 3600
                if age_hours < self._PROFILE_STALE_HOURS:
                    return row.profile_json
        except Exception as exc:
            logger.exception("ensure_fresh_profile failed, rolling back: %s", exc)
            self.db.rollback()
        return self.rebuild_user_profile(user_id)
