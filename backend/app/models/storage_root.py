from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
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
    from app.models.scan_job import ScanJob


class StorageRoot(Base):
    __tablename__ = "storage_roots"
    __table_args__ = (
        UniqueConstraint("root_path", name="uq_storage_roots_root_path"),
        CheckConstraint(
            "source_type IN ('nas', 'local', 'external', 'documents')",
            name="ck_storage_roots_source_type",
        ),
        CheckConstraint(
            "scan_mode IN ('scheduled', 'manual', 'watch')",
            name="ck_storage_roots_scan_mode",
        ),
        CheckConstraint(
            "trust_level IN ('low', 'normal', 'high')",
            name="ck_storage_roots_trust_level",
        ),
        Index("ix_storage_roots_is_enabled", "is_enabled"),
        Index("ix_storage_roots_source_type", "source_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    source_type: Mapped[str] = mapped_column(Text, nullable=False)
    root_path: Mapped[str] = mapped_column(Text, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    scan_mode: Mapped[str] = mapped_column(
        Text, nullable=False, default="scheduled", server_default="scheduled"
    )
    trust_level: Mapped[str] = mapped_column(
        Text, nullable=False, default="normal", server_default="normal"
    )
    priority: Mapped[int] = mapped_column(
        Integer, nullable=False, default=100, server_default="100"
    )
    path_case_sensitive: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
    last_scan_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    content_items: Mapped[list[ContentItem]] = relationship(back_populates="storage_root")
    content_files: Mapped[list[ContentFile]] = relationship(back_populates="storage_root")
    scan_jobs: Mapped[list[ScanJob]] = relationship(back_populates="storage_root")
