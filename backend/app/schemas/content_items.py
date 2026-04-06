from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import PaginatedResponse

ContentType = Literal["book", "document"]


class ContributorDto(BaseModel):
    person_id: UUID
    display_name: str
    role: str


class PrimaryFileDto(BaseModel):
    id: UUID
    media_format: str
    storage_root_id: UUID


class FacetBucketDto(BaseModel):
    value: str
    label: str
    count: int


class ContentItemsFacetsDto(BaseModel):
    authors: list[FacetBucketDto] = Field(default_factory=list)
    series: list[FacetBucketDto] = Field(default_factory=list)
    genres: list[FacetBucketDto] = Field(default_factory=list)
    years: list[FacetBucketDto] = Field(default_factory=list)
    languages: list[FacetBucketDto] = Field(default_factory=list)
    formats: list[FacetBucketDto] = Field(default_factory=list)


class ContentItemCardDto(BaseModel):
    id: UUID
    content_type: ContentType
    title: str
    original_title: str | None = None
    language: str | None = None
    publication_year: int | None = None
    summary: str | None = None
    has_text: bool = False
    has_cover: bool = False
    metadata_quality: str = "raw"
    contributors: list[ContributorDto] = []
    genres: list[str] = []
    keywords: list[str] = []
    series_name: str | None = None
    series_position: float | None = None
    identifiers: list[dict[str, str]] = []
    file_size_bytes: int | None = None
    page_count: int | None = None
    search_scope: Literal["catalog-metadata"] = "catalog-metadata"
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
    downloads_url: str | None = None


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
    original_title: str | None = None
    language: str | None = None
    publication_year: int | None = None
    summary: str | None = None
    annotation: str | None = None
    description: str | None = None
    metadata_quality: str = "raw"
    contributors: list[ContributorDto] = []
    genres: list[str] = []
    keywords: list[str] = []
    series_name: str | None = None
    series_position: float | None = None
    source_language: str | None = None
    publisher: str | None = None
    identifiers: list[dict[str, str]] = []
    file_size_bytes: int | None = None
    page_count: int | None = None
    raw_publication_date: str | None = None
    raw_metadata_excerpt: dict[str, object] | None = None
    search_scope: Literal["catalog-metadata"] = "catalog-metadata"
    book_details: BookDetailsDto | None = None
    document_details: DocumentDetailsDto | None = None
    files: list[ContentFileDto] = []


class TextStatusDto(BaseModel):
    content_item_id: UUID
    has_text: bool
    reader_status: Literal["ready", "pending", "unavailable"] = "unavailable"
    char_count: int = 0
    extraction_method: str | None = None
    text_storage_strategy: Literal["metadata-plus-runtime"] = "metadata-plus-runtime"


class PaginatedContentItemsResponse(PaginatedResponse[ContentItemCardDto]):
    facets: ContentItemsFacetsDto = Field(default_factory=ContentItemsFacetsDto)
