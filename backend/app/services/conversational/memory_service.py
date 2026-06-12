"""Memory service for conversational companion.

Handles:
- Injection of personal context (notes, highlights, reading history) as highest priority.
- Conversation history summarization / recent turns.
- Long-term user profile building (future).

See /conversational-memory skill and plan.md Phase 3 (advanced memory layer).

Implements Level 0 personal + persistent conv history (file-based for now) + basic profile from history+personal.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, UTC
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact

CONV_HISTORY_DIR = Path("data/conversation-history")
CONV_HISTORY_DIR.mkdir(parents=True, exist_ok=True)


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

        # Long-term conv history + profile (Phase 3)
        conv_history = self._load_conversation_history(user_id, limit=10)
        profile = self._build_basic_profile(recent_books, conv_history, key_notes)

        if conv_history:
            trace["conv_history_turns"] = len(conv_history)
            trace["long_term_recall_used"] = True
            summary += f"\n\nДолгосрочная память: {profile.get('summary', 'профиль строится по истории.')}"
            if profile.get("key_themes"):
                summary += f" Ключевые темы: {', '.join(profile['key_themes'][:3])}."

        return PersonalContext(
            summary=summary,
            key_notes=key_notes,
            recent_books=recent_books,
            trace=trace,
        )

    def _load_conversation_history(self, user_id: UUID, limit: int = 20) -> list[dict[str, Any]]:
        """Load recent conv turns from persistent file (conversation-hot + long-term)."""
        hist_file = CONV_HISTORY_DIR / f"{user_id}.jsonl"
        if not hist_file.exists():
            return []
        turns: list[dict[str, Any]] = []
        try:
            with hist_file.open("r", encoding="utf-8") as f:
                for line in f:
                    if line.strip():
                        turns.append(json.loads(line))
            return turns[-limit:]  # most recent
        except Exception:
            return []

    async def get_conversation_history(self, user_id: UUID, limit: int = 20) -> list[dict[str, Any]]:
        """Public: recent conv turns for long-term recall injection."""
        return self._load_conversation_history(user_id, limit)

    def append_conversation_turn(
        self, user_id: UUID, user_message: str, assistant_response: str, trace: dict[str, Any] | None = None
    ) -> None:
        """Persist a turn for long-term recall (Phase 3 memory layer)."""
        hist_file = CONV_HISTORY_DIR / f"{user_id}.jsonl"
        turn = {
            "ts": datetime.now(UTC).isoformat(),
            "user": user_message[:500],  # truncate for size
            "assistant": assistant_response[:800],
            "trace": trace or {},
        }
        try:
            with hist_file.open("a", encoding="utf-8") as f:
                f.write(json.dumps(turn, ensure_ascii=False) + "\n")
        except Exception:
            pass  # graceful, memory is best-effort

    def _build_basic_profile(
        self, recent_books: list[str], conv_history: list[dict], key_notes: list[str]
    ) -> dict[str, Any]:
        """Simple profile from personal + history (future: LLM-assisted extraction)."""
        themes: set[str] = set()
        for turn in conv_history[-5:]:
            text = (turn.get("user", "") + " " + turn.get("assistant", "")).lower()
            for kw in ("философия", "смысл", "жизнь", "книга", "чтение", "память", "übermensch", "ницше"):
                if kw in text:
                    themes.add(kw)
        return {
            "summary": f"Профиль: интерес к {', '.join(list(themes)[:3]) or 'личному чтению'}.",
            "key_themes": list(themes)[:5],
            "recent_engagement": recent_books[:3],
        }
