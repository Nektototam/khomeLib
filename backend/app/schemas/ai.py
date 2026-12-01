from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class AiSourceDto(BaseModel):
    content_item_id: UUID
    title: str
    source_file_id: UUID | None = None
    semantic_score: float | None = None
    reason: str
    snippet: str | None = None
    locator: dict[str, Any] = Field(default_factory=dict)


class LibraryChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    session_id: UUID | None = None
    filters: dict[str, list[str]] = Field(default_factory=dict)


class AiChatResponse(BaseModel):
    session_id: UUID
    message_id: UUID
    role: str = "assistant"
    content: str
    sources: list[AiSourceDto] = Field(default_factory=list)


# --- Conversational Core (spec 022) ---

class ConversationalChatRequest(BaseModel):
    """Request for the primary AI companion chat (chat as main surface).

    Identity comes from the authenticated session (A.1); user_id is never
    accepted from the body.
    """
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: UUID | None = Field(
        default=None,
        description=(
            "Existing thread to continue (A.3). Omit to start a new conversation; "
            "the server returns the resolved id."
        ),
    )
    replace: Literal["none", "assistant", "exchange"] = Field(
        default="none",
        description=(
            "none: append a new turn. assistant: drop the last assistant answer and "
            "regenerate it for the same user message. exchange: drop the last "
            "user+assistant pair and treat this message as an edited question."
        ),
    )


class ConversationalChatResponse(BaseModel):
    """Response shape for conversational turns.

    Mirrors internal ChatTurn but as stable API contract.
    Includes suggested_actions for evolutionary handoff to reader/catalog.
    retrieval_trace for observability/cost (internal, may be trimmed later).
    Sources are flexible dicts for now (personal + future coarse/ondemand
    have different shapes than legacy AiSourceDto).
    """
    conversation_id: UUID | None = None
    user_message: str
    assistant_response: str
    sources: list[dict[str, Any]] = Field(default_factory=list)
    suggested_actions: list[dict[str, Any]] = Field(default_factory=list)
    retrieval_trace: dict[str, Any] | None = None


# --- Conversation history read API (spec 022, A.3 / D.4) ---

class ConversationSummaryDto(BaseModel):
    """Lightweight thread descriptor for the conversation list view."""

    id: UUID
    title: str | None = None
    content_item_id: UUID | None = None
    turn_count: int = 0
    created_at: datetime
    updated_at: datetime
    last_activity_at: datetime


class ConversationListResponse(BaseModel):
    items: list[ConversationSummaryDto] = Field(default_factory=list)
    total: int
    limit: int
    offset: int


class ConversationTurnDto(BaseModel):
    """One persisted turn rendered back to its owner (own data only, A.1)."""

    id: UUID
    role: str
    content: str
    sources: list[dict[str, Any]] | None = None
    created_at: datetime


class ConversationDetailResponse(BaseModel):
    """A single thread with its turns (bounded) for restoring the chat surface."""

    id: UUID
    title: str | None = None
    content_item_id: UUID | None = None
    created_at: datetime
    updated_at: datetime
    last_activity_at: datetime
    turns: list[ConversationTurnDto] = Field(default_factory=list)
    total_turns: int
    limit: int
    offset: int
