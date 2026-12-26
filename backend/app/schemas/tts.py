from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

TtsChapterState = Literal["ready", "processing", "pending"]


class TtsVoiceDto(BaseModel):
    voice_id: str
    language_code: str
    display_name: str
    gender: str | None = None


class TtsConfigDto(BaseModel):
    enabled: bool
    provider: str
    model: str
    voices_by_language: dict[str, list[TtsVoiceDto]] = Field(default_factory=dict)
    monthly_chars_used: int = 0
    monthly_char_limit: int = 950_000
    month_key: str


class TtsChapterStatusDto(BaseModel):
    chapter_idx: int
    title: str
    char_count: int
    status: TtsChapterState
    duration_ms: int | None = None


class TtsPlaybackStateDto(BaseModel):
    provider: str
    voice_id: str | None = None
    playback_rate: float = 1.0
    chapter_idx: int = 0
    position_ms: int = 0
    paragraph_idx: int = 0
    updated_at: datetime | None = None


class TtsBookStatusDto(BaseModel):
    enabled: bool
    content_item_id: UUID
    provider: str
    language: str
    selected_voice_id: str | None = None
    has_cache: bool = False
    chapters: list[TtsChapterStatusDto] = Field(default_factory=list)
    playback_state: TtsPlaybackStateDto | None = None
    monthly_chars_used: int = 0
    monthly_char_limit: int = 950_000


class TtsPrepareChapterRequest(BaseModel):
    voice_id: str | None = None
    allow_over_quota: bool = False


class TtsPrepareChapterResponseDto(BaseModel):
    content_item_id: UUID
    chapter_idx: int
    voice_id: str
    language: str
    status: Literal["ready"] = "ready"
    cached: bool = False
    duration_ms: int
    chars_billed: int = 0
    estimated_cost_usd: float = 0.0
    monthly_chars_used: int = 0
    monthly_char_limit: int = 950_000


class TtsSyncEntryDto(BaseModel):
    paragraph_idx: int
    start_ms: int
    end_ms: int


class TtsChapterSyncDto(BaseModel):
    content_item_id: UUID
    chapter_idx: int
    voice_id: str
    entries: list[TtsSyncEntryDto] = Field(default_factory=list)


class TtsPlaybackStateUpdateRequest(BaseModel):
    provider: str | None = None
    voice_id: str | None = None
    playback_rate: float = Field(default=1.0, ge=0.5, le=2.5)
    chapter_idx: int = Field(default=0, ge=0)
    position_ms: int = Field(default=0, ge=0)
    paragraph_idx: int = Field(default=0, ge=0)


class TtsLocateRequest(BaseModel):
    excerpt: str | None = Field(default=None, max_length=1000)
    toc_label: str | None = Field(default=None, max_length=300)
    fraction: float | None = Field(default=None, ge=0.0, le=1.0)


class TtsLocateResponseDto(BaseModel):
    content_item_id: UUID
    chapter_idx: int
    paragraph_idx: int
    chapter_fraction: float
    match_strategy: Literal["excerpt", "toc_label", "fraction", "default"]
