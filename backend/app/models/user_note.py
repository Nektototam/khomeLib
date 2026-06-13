"""ORM model for explicit personal notes and highlights (spec 022, A.2).

A user-scoped artifact created either from the reader or from a chat
``suggest_action`` (create_note / highlight). These feed the Level 0 personal
context (highest-priority retrieval signal). All access is user-scoped (A.1).

Kept SQLite-creatable (plain column types) so unit tests run without PostgreSQL.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.content_item import ContentItem
    from app.models.user_account import UserAccount


class UserNote(Base):
    """A note or highlight a user attached to a content item."""

    __tablename__ = "user_notes"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('note', 'highlight')",
            name="ck_user_notes_kind",
        ),
        Index("ix_user_notes_user_created_at", "user_id", "created_at"),
        Index("ix_user_notes_user_content_item", "user_id", "content_item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("user_accounts.id", ondelete="CASCADE"),
        nullable=False,
    )
    content_item_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("content_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="note",
        server_default="note",
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    locator: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    source: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    user: Mapped[UserAccount] = relationship(back_populates="notes")
    content_item: Mapped[ContentItem] = relationship()
