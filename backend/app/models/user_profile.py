"""Persisted user profile for the conversational companion (spec 022, C.3).

Stores derived long-term signals (recurring themes, preferences, engagement
patterns) that the memory service builds from user artifacts, notes, and
conversation history. On MVP this is rebuilt periodically; future versions
may update incrementally per turn.

One row per user. The profile_json contains structured signals (not raw text)
used to personalize system prompts and retrieval weighting.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class UserProfile(Base):
    """Derived long-term signal profile for the AI companion."""

    __tablename__ = "user_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("user_accounts.id", ondelete="CASCADE"),
        primary_key=True,
    )
    profile_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict,
        server_default="{}",
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
