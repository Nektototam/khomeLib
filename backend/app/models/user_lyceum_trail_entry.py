from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    JSON,
    CheckConstraint,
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


class UserLyceumTrailEntry(Base):
    __tablename__ = "user_lyceum_trail_entries"
    __table_args__ = (
        CheckConstraint(
            "mode IN ('book', 'passage')", name="ck_user_lyceum_trail_entries_mode"
        ),
        UniqueConstraint(
            "user_id", "source_message_id", name="uq_user_lyceum_trail_entries_user_message"
        ),
        Index("ix_user_lyceum_trail_entries_user_created_at", "user_id", "created_at"),
        Index("ix_user_lyceum_trail_entries_user_saved_at", "user_id", "saved_at"),
        Index("ix_user_lyceum_trail_entries_content_item_id", "content_item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("user_accounts.id", ondelete="CASCADE"),
        nullable=False,
    )
    content_item_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("content_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    mode: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str | None] = mapped_column(Text, nullable=True)
    fragment: Mapped[str | None] = mapped_column(Text, nullable=True)
    place_label: Mapped[str | None] = mapped_column(Text, nullable=True)
    place_hint: Mapped[str | None] = mapped_column(Text, nullable=True)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    source_titles_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    source_session_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_message_id: Mapped[str] = mapped_column(Text, nullable=False)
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
    saved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped[UserAccount] = relationship(back_populates="lyceum_trail_entries")
    content_item: Mapped[ContentItem | None] = relationship(back_populates="lyceum_trail_entries")