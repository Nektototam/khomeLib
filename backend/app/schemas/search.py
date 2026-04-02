from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class SemanticSearchRequest(BaseModel):
    query: str
    filters: dict[str, list[str]] = Field(default_factory=dict)
    limit: int = Field(default=10, ge=1, le=50)


class SemanticSearchResultDto(BaseModel):
    content_item_id: UUID
    title: str
    content_type: str
    source_file_id: UUID | None = None
    chunk_id: UUID
    semantic_score: float
    reason: str
    snippet: str | None = None
    locator: dict[str, Any] = Field(default_factory=dict)


class SemanticSearchResponse(BaseModel):
    items: list[SemanticSearchResultDto] = Field(default_factory=list)
    total: int = 0
    query: str