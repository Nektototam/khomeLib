from typing import Any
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
    message: str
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
    conversation_history: list[str] | None = Field(
        default=None,
        description="Recent turn texts for short-term memory (deprecated fallback; server-authoritative history is the target per A.1)"
    )


class ConversationalChatResponse(BaseModel):
    """Response shape for conversational turns.

    Mirrors internal ChatTurn but as stable API contract.
    Includes suggested_actions for evolutionary handoff to reader/catalog.
    retrieval_trace for observability/cost (internal, may be trimmed later).
    Sources are flexible dicts for now (personal + future coarse/ondemand have different shapes than legacy AiSourceDto).
    """
    conversation_id: UUID
    user_message: str
    assistant_response: str
    sources: list[dict[str, Any]] = Field(default_factory=list)
    suggested_actions: list[dict[str, Any]] = Field(default_factory=list)
    retrieval_trace: dict[str, Any] | None = None
