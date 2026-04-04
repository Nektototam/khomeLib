from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

ScanMode = Literal["full", "incremental"]
LifecycleControlAction = Literal["pause", "cancel"]
JobStatus = Literal["queued", "running", "paused", "cancelled", "completed", "error"]


class ScanRequest(BaseModel):
    storage_root_ids: list[UUID] = Field(default_factory=list)
    mode: ScanMode = "incremental"
    max_files: int | None = Field(default=None, ge=1)
    max_archive_members_per_archive: int | None = Field(default=None, ge=1)


class ScanQueuePayload(BaseModel):
    job_id: UUID
    storage_root_ids: list[UUID] = Field(default_factory=list)
    mode: ScanMode = "incremental"
    max_files: int | None = Field(default=None, ge=1)
    max_archive_members_per_archive: int | None = Field(default=None, ge=1)


class EmbeddingBackfillRequest(BaseModel):
    limit: int = Field(default=100, ge=1, le=1000)


class EmbeddingBackfillResponse(BaseModel):
    status: str = "queued"
    chunk_count: int


class EmbeddingQueuePayload(BaseModel):
    chunk_ids: list[UUID] = Field(default_factory=list)


class ScanJobDto(BaseModel):
    id: UUID
    storage_root_id: UUID | None = None
    job_type: str
    mode: ScanMode = "incremental"
    status: JobStatus
    started_at: datetime
    finished_at: datetime | None = None
    stats: dict[str, Any] = Field(default_factory=dict)
    requested_action: LifecycleControlAction | None = None
    requested_action_at: datetime | None = None


class ScanEnqueueResponse(BaseModel):
    job_id: UUID
    status: JobStatus


class ArchiveTerminalScanJobsRequest(BaseModel):
    statuses: list[JobStatus] = Field(default_factory=list)
    storage_root_id: UUID | None = None


class ArchiveTerminalScanJobsResponse(BaseModel):
    archived_count: int


class IngestEventDto(BaseModel):
    id: UUID
    content_file_id: UUID
    event_type: str
    status: str
    payload_json: dict[str, int | str | bool | None] = Field(default_factory=dict)
    created_at: datetime
