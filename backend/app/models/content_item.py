from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.content_file import ContentFile
    from app.models.content_text import ContentText
    from app.models.storage_root import StorageRoot
    from app.models.user_content_artifact import UserContentArtifact
    from app.models.user_lyceum_trail_entry import UserLyceumTrailEntry
    from app.models.user_reader_state import UserReaderState


class ContentItem(Base):
    __tablename__ = "content_items"
    __table_args__ = (
        CheckConstraint(
            "content_type IN ('book', 'document')",
            name="ck_content_items_content_type",
        ),
        CheckConstraint(
            "ingest_status IN ('pending', 'indexed', 'partial', 'error')",
            name="ck_content_items_ingest_status",
        ),
        CheckConstraint(
            "metadata_quality IN ('raw', 'normalized', 'verified')",
            name="ck_content_items_metadata_quality",
        ),
        Index("ix_content_items_storage_root_id", "storage_root_id"),
        Index("ix_content_items_content_type", "content_type"),
        Index("ix_content_items_normalized_title", "normalized_title"),
        Index("ix_content_items_language", "language"),
        Index("ix_content_items_publication_year", "publication_year"),
        Index("ix_content_items_ingest_status", "ingest_status"),
        Index("ix_content_items_is_deleted_title", "is_deleted", "title"),
        Index("ix_content_items_is_deleted_updated_at", "is_deleted", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    storage_root_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("storage_roots.id", ondelete="SET NULL"), nullable=True
    )
    content_type: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    title_sort: Mapped[str | None] = mapped_column(Text, nullable=True)
    normalized_title: Mapped[str | None] = mapped_column(Text, nullable=True)
    language: Mapped[str | None] = mapped_column(Text, nullable=True)
    publication_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    annotation: Mapped[str | None] = mapped_column(Text, nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    searchable_metadata_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    canonical_file_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, nullable=True
    )
    cover_asset_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    has_text: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    has_cover: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    ingest_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="pending", server_default="pending"
    )
    metadata_quality: Mapped[str] = mapped_column(
        Text, nullable=False, default="raw", server_default="raw"
    )
    dedupe_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_confidence: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    is_deleted: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    storage_root: Mapped["StorageRoot | None"] = relationship(back_populates="content_items")
    content_files: Mapped[list[ContentFile]] = relationship(back_populates="content_item")
    content_texts: Mapped[list[ContentText]] = relationship(back_populates="content_item")
    reader_states: Mapped[list[UserReaderState]] = relationship(back_populates="content_item")
    user_content_artifacts: Mapped[list[UserContentArtifact]] = relationship(
        back_populates="content_item"
    )
    lyceum_trail_entries: Mapped[list[UserLyceumTrailEntry]] = relationship(
        back_populates="content_item"
    )
