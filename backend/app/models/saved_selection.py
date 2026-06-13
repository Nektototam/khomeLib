"""ORM model for a user's saved selection / reading list (spec 022, A.2).

A user-scoped, flat list of content items the user explicitly saved — either
from the catalog/reader or from a chat ``suggest_action`` (add_to_selection).
At MVP the selection is a single flat list (one entry per content item per
user); named multi-collections can evolve from this later.

All access is user-scoped (A.1). Kept SQLite-creatable (plain column types) so
unit tests run without PostgreSQL.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.content_item import ContentItem
    from app.models.user_account import UserAccount


class SavedSelection(Base):
    """A content item a user saved to their personal selection."""

    __tablename__ = "saved_selections"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "content_item_id",
            name="uq_saved_selections_user_content_item",
        ),
        Index("ix_saved_selections_user_created_at", "user_id", "created_at"),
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
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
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

    user: Mapped[UserAccount] = relationship(back_populates="saved_selections")
    content_item: Mapped[ContentItem] = relationship()
