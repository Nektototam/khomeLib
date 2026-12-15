from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    BIGINT,
    JSON,
    Boolean,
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
    from app.models.content_file_export import ContentFileExportArtifact
    from app.models.content_item import ContentItem
    from app.models.content_text import ContentText
    from app.models.ingest_event import IngestEvent
    from app.models.storage_root import StorageRoot


class ContentFile(Base):
    __tablename__ = "content_files"
    __table_args__ = (
        UniqueConstraint(
            "storage_root_id",
            "relative_path",
            name="uq_content_files_storage_root_relative_path",
        ),
        CheckConstraint(
            "extract_status IN ('pending', 'indexed', 'partial', 'error', 'unsupported')",
            name="ck_content_files_extract_status",
        ),
        Index("ix_content_files_content_item_id", "content_item_id"),
        Index("ix_content_files_storage_root_id", "storage_root_id"),
        Index("ix_content_files_hash_sha256", "hash_sha256"),
        Index("ix_content_files_is_available", "is_available"),
        Index("ix_content_files_is_primary", "is_primary"),
        Index("ix_content_files_media_format", "media_format"),
        Index("ix_content_files_extract_status", "extract_status"),
        Index(
            "ix_content_files_storage_root_last_seen_at",
            "storage_root_id",
            "last_seen_at",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    content_item_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("content_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    storage_root_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("storage_roots.id", ondelete="CASCADE"),
        nullable=False,
    )
    relative_path: Mapped[str] = mapped_column(Text, nullable=False)
    archive_relative_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    archive_member_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    absolute_path_cache: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_name: Mapped[str] = mapped_column(Text, nullable=False)
    extension: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_format: Mapped[str | None] = mapped_column(Text, nullable=True)
    mime_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_size_bytes: Mapped[int] = mapped_column(
        BIGINT,
        nullable=False,
        default=0,
        server_default="0",
    )
    file_mtime: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    file_ctime: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    hash_sha256: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    parser_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    parser_version: Mapped[str | None] = mapped_column(Text, nullable=True)
    extract_status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="pending",
        server_default="pending",
    )
    is_available: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )
    is_primary: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )
    discovered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    raw_metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
    )
    parse_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    content_item: Mapped[ContentItem] = relationship(back_populates="content_files")
    storage_root: Mapped[StorageRoot] = relationship(back_populates="content_files")
    ingest_events: Mapped[list[IngestEvent]] = relationship(back_populates="content_file")
    content_texts: Mapped[list[ContentText]] = relationship(back_populates="source_file")
    export_artifacts: Mapped[list[ContentFileExportArtifact]] = relationship(
        back_populates="content_file"
    )
