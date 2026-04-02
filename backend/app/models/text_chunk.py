from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.chunk_embedding import ChunkEmbedding
    from app.models.content_item import ContentItem
    from app.models.content_text import ContentText


class TextChunk(Base):
    __tablename__ = "text_chunks"
    __table_args__ = (
        UniqueConstraint("content_text_id", "chunk_index", name="uq_text_chunks_text_chunk_index"),
        CheckConstraint(
            "embedding_status IN ('pending', 'ready', 'error', 'skipped')",
            name="ck_text_chunks_embedding_status",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    content_text_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("content_texts.id", ondelete="CASCADE"),
        nullable=False,
    )
    content_item_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("content_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section_label: Mapped[str | None] = mapped_column(Text, nullable=True)
    locator_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    chunk_text: Mapped[str] = mapped_column(Text, nullable=False)
    char_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    char_end: Mapped[int | None] = mapped_column(Integer, nullable=True)
    token_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    embedding_status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="pending",
        server_default="pending",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    content_text: Mapped[ContentText] = relationship(back_populates="text_chunks")
    content_item: Mapped[ContentItem] = relationship(back_populates="text_chunks")
    chunk_embedding: Mapped[ChunkEmbedding | None] = relationship(back_populates="chunk")
