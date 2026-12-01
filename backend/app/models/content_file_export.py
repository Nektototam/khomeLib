from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BIGINT,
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
    from app.models.content_file import ContentFile


class ContentFileExportArtifact(Base):
    __tablename__ = "content_file_exports"
    __table_args__ = (
        UniqueConstraint(
            "content_file_id",
            "source_signature",
            "target_format",
            "delivery_profile",
            name="uq_content_file_exports_signature_target_profile",
        ),
        CheckConstraint(
            "status IN ('pending', 'ready', 'error', 'stale', 'unsupported')",
            name="ck_content_file_exports_status",
        ),
        Index("ix_content_file_exports_content_file_id", "content_file_id"),
        Index("ix_content_file_exports_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    content_file_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("content_files.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_signature: Mapped[str] = mapped_column(Text, nullable=False)
    source_hash_sha256: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_format: Mapped[str] = mapped_column(Text, nullable=False)
    delivery_profile: Mapped[str] = mapped_column(Text, nullable=False)
    converter_name: Mapped[str] = mapped_column(Text, nullable=False)
    converter_version: Mapped[str | None] = mapped_column(Text, nullable=True)
    storage_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    mime_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_size_bytes: Mapped[int] = mapped_column(
        BIGINT,
        nullable=False,
        default=0,
        server_default="0",
    )
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="pending",
        server_default="pending",
    )
    error_code: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    generated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_accessed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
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

    content_file: Mapped[ContentFile] = relationship(back_populates="export_artifacts")
