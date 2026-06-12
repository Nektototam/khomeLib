"""Memory service for conversational companion.

Handles:
- Injection of personal context (notes, highlights, reading history) as highest priority.
- Conversation history summarization / recent turns.
- Long-term user profile building (future).

See /conversational-memory skill and plan.md Phase 1/3.

Now implements basic Level 0 personal from user_content_artifacts (recent engagements).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact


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
                "Пользователь имеет в личной библиотеке и недавно взаимодействовал со следующими книгами (высший приоритет для ответов): "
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

        # key_notes placeholder — explicit notes/highlights not modeled in artifact yet;
        # can be extended when reader annotations or separate note model appears.
        key_notes: list[str] = []

        return PersonalContext(
            summary=summary,
            key_notes=key_notes,
            recent_books=recent_books,
            trace=trace,
        )
