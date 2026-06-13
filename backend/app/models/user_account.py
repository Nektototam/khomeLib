from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.conversation import Conversation
    from app.models.saved_selection import SavedSelection
    from app.models.user_content_artifact import UserContentArtifact
    from app.models.user_lyceum_trail_entry import UserLyceumTrailEntry
    from app.models.user_note import UserNote
    from app.models.user_reader_state import UserReaderState
    from app.models.user_session import UserSession


class UserAccount(Base):
    __tablename__ = "user_accounts"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    username: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    is_admin: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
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
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    disabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    sessions: Mapped[list[UserSession]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    reader_states: Mapped[list[UserReaderState]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    content_artifacts: Mapped[list[UserContentArtifact]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    lyceum_trail_entries: Mapped[list[UserLyceumTrailEntry]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    conversations: Mapped[list[Conversation]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    notes: Mapped[list[UserNote]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    saved_selections: Mapped[list[SavedSelection]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
