from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class AiSourceDto(BaseModel):
    content_item_id: UUID
    title: str
    source_file_id: UUID | None = None
    chunk_id: UUID | None = None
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
