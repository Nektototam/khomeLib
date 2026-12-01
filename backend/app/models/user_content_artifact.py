from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.content_file import ContentFile
    from app.models.content_item import ContentItem
    from app.models.user_account import UserAccount


class UserContentArtifact(Base):
    __tablename__ = "user_content_artifacts"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "content_item_id", name="uq_user_content_artifacts_user_content_item"
        ),
        CheckConstraint(
            "status IN ('ready', 'stale', 'error')",
            name="ck_user_content_artifacts_status",
        ),
        Index("ix_user_content_artifacts_user_id", "user_id"),
        Index("ix_user_content_artifacts_content_item_id", "content_item_id"),
        Index(
            "ix_user_content_artifacts_user_last_accessed_at",
            "user_id",
            "last_accessed_at",
        ),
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
    source_file_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("content_files.id", ondelete="SET NULL"),
        nullable=True,
    )
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    source_signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_format: Mapped[str | None] = mapped_column(Text, nullable=True)
    mime_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    language: Mapped[str | None] = mapped_column(Text, nullable=True)
    extraction_method: Mapped[str | None] = mapped_column(Text, nullable=True)
    char_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    search_segment_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="ready",
        server_default="ready",
    )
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
    last_accessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user: Mapped[UserAccount] = relationship(back_populates="content_artifacts")
    content_item: Mapped[ContentItem] = relationship(back_populates="user_content_artifacts")
    source_file: Mapped[ContentFile | None] = relationship()