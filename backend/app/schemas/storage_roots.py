from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.core.storage_paths import normalize_storage_root_path

SourceType = Literal["nas", "local", "external", "documents"]
ScanMode = Literal["scheduled", "manual", "watch"]
TrustLevel = Literal["low", "normal", "high"]


class StorageRootDto(BaseModel):
    id: UUID
    name: str
    source_type: SourceType
    root_path: str
    is_enabled: bool
    scan_mode: ScanMode
    trust_level: TrustLevel
    priority: int
    last_scan_at: datetime | None = None


class StorageRootCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    source_type: SourceType
    root_path: str = Field(min_length=1, max_length=1024)
    scan_mode: ScanMode = "scheduled"
    trust_level: TrustLevel = "normal"
    priority: int = 100
    notes: str | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("name must not be empty")
        return stripped

    @field_validator("root_path")
    @classmethod
    def normalize_root_path(cls, value: str) -> str:
        normalized = normalize_storage_root_path(value)
        if not normalized:
            raise ValueError("root_path must not be empty")
        return normalized


class StorageRootUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    root_path: str | None = Field(default=None, min_length=1, max_length=1024)
    is_enabled: bool | None = None
    scan_mode: ScanMode | None = None
    trust_level: TrustLevel | None = None
    priority: int | None = None
    notes: str | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("name must not be empty")
        return stripped

    @field_validator("root_path")
    @classmethod
    def normalize_root_path(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = normalize_storage_root_path(value)
        if not normalized:
            raise ValueError("root_path must not be empty")
        return normalized


class StorageRootStatsDto(BaseModel):
    storage_root_id: UUID
    files_count: int
    books_count: int
    documents_count: int
    parse_errors_count: int
    last_scan_at: datetime | None = None
