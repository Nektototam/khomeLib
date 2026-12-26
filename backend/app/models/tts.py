from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class TtsUsageLog(Base):
    __tablename__ = "tts_usage_log"
    __table_args__ = (
        Index("ix_tts_usage_log_month_key", "month_key"),
        Index("ix_tts_usage_log_content_item_id", "content_item_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    month_key: Mapped[str] = mapped_column(Text, nullable=False)
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(Text, nullable=False)
    voice_id: Mapped[str] = mapped_column(Text, nullable=False)
    content_item_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("content_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    chapter_idx: Mapped[int] = mapped_column(Integer, nullable=False)
    chars_count: Mapped[int] = mapped_column(Integer, nullable=False)
    audio_seconds: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
        server_default="0",
    )
    estimated_cost_usd: Mapped[float] = mapped_column(
        Numeric(10, 6),
        nullable=False,
        default=0.0,
        server_default="0",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class TtsPlaybackState(Base):
    __tablename__ = "tts_playback_state"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "content_item_id",
            name="uq_tts_playback_state_user_content_item",
        ),
        Index("ix_tts_playback_state_user_id", "user_id"),
        Index("ix_tts_playback_state_content_item_id", "content_item_id"),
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
    provider: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="google_chirp3_hd",
        server_default="google_chirp3_hd",
    )
    voice_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    playback_rate: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=1.0,
        server_default="1.0",
    )
    chapter_idx: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    position_ms: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    paragraph_idx: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
