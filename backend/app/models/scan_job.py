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
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.storage_root import StorageRoot


class ScanJob(Base):
    __tablename__ = "scan_jobs"
    __table_args__ = (
        CheckConstraint("job_type IN ('scan')", name="ck_scan_jobs_job_type"),
        CheckConstraint(
            "status IN ('queued', 'running', 'paused', 'cancelled', 'completed', 'error')",
            name="ck_scan_jobs_status",
        ),
        CheckConstraint(
            "mode IN ('full', 'incremental')",
            name="ck_scan_jobs_mode",
        ),
        Index("ix_scan_jobs_status", "status"),
        Index("ix_scan_jobs_started_at", "started_at"),
        Index("ix_scan_jobs_storage_root_id", "storage_root_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    storage_root_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("storage_roots.id", ondelete="SET NULL"),
        nullable=True,
    )
    job_type: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="scan",
        server_default="scan",
    )
    mode: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="incremental",
        server_default="incremental",
    )
    status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="queued",
        server_default="queued",
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    stats: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    request_payload_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
        server_default=text("'{}'"),
    )
    checkpoint_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    control_request_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    storage_root: Mapped[StorageRoot | None] = relationship(back_populates="scan_jobs")
