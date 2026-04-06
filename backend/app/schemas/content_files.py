from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class DownloadOfferDto(BaseModel):
    offer_key: str
    kind: Literal["original", "converted"]
    label: str
    description: str | None = None
    source_file_id: UUID
    target_format: str | None = None
    delivery_profile: str | None = None
    availability_status: Literal["ready", "can_generate", "pending", "unsupported", "error"]
    unsupported_reason: str | None = None
    download_url: str | None = None
    prepare_url: str | None = None
    mime_type: str | None = None
    file_name: str | None = None
    artifact_id: UUID | None = None


class DownloadOfferListResponse(BaseModel):
    content_file_id: UUID
    offers: list[DownloadOfferDto] = Field(default_factory=list)


class PrepareExportRequest(BaseModel):
    target_format: str
    delivery_profile: str
    force_regenerate: bool = False


class PrepareExportResponse(BaseModel):
    export_id: UUID
    content_file_id: UUID
    target_format: str
    delivery_profile: str
    status: Literal["ready", "pending", "error", "unsupported", "stale"]
    message: str | None = None
    file_name: str | None = None
    mime_type: str | None = None
    download_url: str | None = None
