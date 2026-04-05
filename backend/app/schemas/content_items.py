from typing import Literal
from uuid import UUID

from pydantic import BaseModel

ContentType = Literal["book", "document"]


class ContributorDto(BaseModel):
    person_id: UUID
    display_name: str
    role: str


class PrimaryFileDto(BaseModel):
    id: UUID
    media_format: str
    storage_root_id: UUID


class ContentItemCardDto(BaseModel):
    id: UUID
    content_type: ContentType
    title: str
    language: str | None = None
    publication_year: int | None = None
    summary: str | None = None
    has_text: bool = False
    has_cover: bool = False
    metadata_quality: str = "raw"
    contributors: list[ContributorDto] = []
    series_name: str | None = None
    series_position: float | None = None
    primary_file: PrimaryFileDto | None = None
    cover_url: str | None = None


class ContentFileDto(BaseModel):
    id: UUID
    storage_root_id: UUID
    file_name: str
    media_format: str | None = None
    mime_type: str | None = None
    is_primary: bool = False
    is_available: bool = True


class BookDetailsDto(BaseModel):
    series_id: UUID | None = None
    series_position: float | None = None
    original_title: str | None = None
    publisher: str | None = None
    isbn: str | None = None
    book_kind: str | None = None


class DocumentDetailsDto(BaseModel):
    document_kind: str | None = None
    organization: str | None = None
    document_date: str | None = None
    subject_area: str | None = None
    identifier: str | None = None


class ContentItemDetailDto(BaseModel):
    id: UUID
    content_type: ContentType
    title: str
    summary: str | None = None
    annotation: str | None = None
    description: str | None = None
    metadata_quality: str = "raw"
    contributors: list[ContributorDto] = []
    genres: list[str] = []
    tags: list[str] = []
    book_details: BookDetailsDto | None = None
    document_details: DocumentDetailsDto | None = None
    files: list[ContentFileDto] = []


class TextStatusDto(BaseModel):
    content_item_id: UUID
    has_text: bool
    prepared_segment_count: int
    chunk_count: int
    embedding_status: str
    text_storage_strategy: Literal["metadata-only"] = "metadata-only"
