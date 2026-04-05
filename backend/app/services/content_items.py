from __future__ import annotations

import uuid
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.sql.elements import ClauseElement

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.text_chunk import TextChunk
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    ContributorDto,
    PrimaryFileDto,
    TextStatusDto,
)


def to_file_dto(model: ContentFile) -> ContentFileDto:
    return ContentFileDto(
        id=model.id,
        storage_root_id=model.storage_root_id,
        file_name=model.file_name,
        media_format=model.media_format,
        mime_type=model.mime_type,
        is_primary=model.is_primary,
        is_available=model.is_available,
    )


def get_primary_file(model: ContentItem) -> ContentFile | None:
    for content_file in model.content_files:
        if content_file.is_primary:
            return content_file
    for content_file in model.content_files:
        if content_file.is_available:
            return content_file
    if model.content_files:
        return model.content_files[0]
    return None


def get_reader_type(model: ContentItem) -> str:
    primary_file = get_primary_file(model)
    if primary_file is None or primary_file.media_format is None:
        return "document-placeholder" if model.content_type == "document" else "book-placeholder"
    return {
        "fb2": "fb2-html",
        "epub": "epub-html",
        "pdf": "pdf-viewer",
    }.get(primary_file.media_format, "document-placeholder")


def _read_primary_file_raw_metadata(model: ContentItem) -> dict[str, Any]:
    primary_file = get_primary_file(model)
    raw_metadata = primary_file.raw_metadata_json if primary_file is not None else None
    return raw_metadata if isinstance(raw_metadata, dict) else {}


def _coerce_string(value: Any) -> str | None:
    if isinstance(value, str):
        normalized = value.strip()
        return normalized or None
    return None


def _coerce_float(value: Any) -> float | None:
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        normalized = value.strip().replace(",", ".")
        if not normalized:
            return None
        try:
            return float(normalized)
        except ValueError:
            return None
    return None


def _build_person_id(display_name: str) -> UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"khomelib-author:{display_name.casefold()}")


def _extract_contributors(raw_metadata: dict[str, Any]) -> list[ContributorDto]:
    raw_contributors = raw_metadata.get("authors")
    if raw_contributors is None:
        raw_contributors = raw_metadata.get("author")

    if isinstance(raw_contributors, list):
        candidates = raw_contributors
    elif raw_contributors is None:
        candidates = []
    else:
        candidates = [raw_contributors]

    contributors: list[ContributorDto] = []
    seen_names: set[str] = set()

    for candidate in candidates:
        display_name: str | None = None
        role = "author"

        if isinstance(candidate, str):
            display_name = _coerce_string(candidate)
        elif isinstance(candidate, dict):
            display_name = _coerce_string(candidate.get("displayName") or candidate.get("name"))
            role = _coerce_string(candidate.get("role")) or "author"

        if display_name is None:
            continue

        normalized_name = display_name.casefold()
        if normalized_name in seen_names:
            continue
        seen_names.add(normalized_name)

        contributors.append(
            ContributorDto(
                person_id=_build_person_id(display_name),
                display_name=display_name,
                role=role,
            )
        )

    return contributors


def _extract_series_metadata(raw_metadata: dict[str, Any]) -> tuple[str | None, float | None]:
    raw_series = raw_metadata.get("series")
    if isinstance(raw_series, dict):
        return (
            _coerce_string(raw_series.get("name")),
            _coerce_float(raw_series.get("position") or raw_series.get("number")),
        )

    return (
        _coerce_string(raw_metadata.get("seriesName") or raw_series),
        _coerce_float(raw_metadata.get("seriesPosition") or raw_metadata.get("seriesNumber")),
    )


def to_card_dto(model: ContentItem) -> ContentItemCardDto:
    primary_file = get_primary_file(model)
    raw_metadata = _read_primary_file_raw_metadata(model)
    contributors = _extract_contributors(raw_metadata)
    series_name, series_position = _extract_series_metadata(raw_metadata)

    return ContentItemCardDto(
        id=model.id,
        content_type=model.content_type,
        title=model.title,
        language=model.language,
        publication_year=model.publication_year,
        summary=model.summary,
        has_text=model.has_text,
        has_cover=model.has_cover,
        metadata_quality=model.metadata_quality,
        contributors=contributors,
        series_name=series_name,
        series_position=series_position,
        primary_file=(
            PrimaryFileDto(
                id=primary_file.id,
                media_format=primary_file.media_format or "unknown",
                storage_root_id=primary_file.storage_root_id,
            )
            if primary_file is not None
            else None
        ),
        cover_url=(
            f"/api/v1/content-items/{model.id}/cover" if model.has_cover else None
        ),
    )


def to_detail_dto(model: ContentItem) -> ContentItemDetailDto:
    return ContentItemDetailDto(
        id=model.id,
        content_type=model.content_type,
        title=model.title,
        summary=model.summary,
        annotation=model.annotation,
        description=model.description,
        metadata_quality=model.metadata_quality,
        contributors=[],
        genres=[],
        tags=[],
        book_details=None,
        document_details=None,
        files=[to_file_dto(content_file) for content_file in model.content_files],
    )


def _build_text_search_clause(db: Session, q: str) -> ClauseElement:
    """Return a WHERE clause for text search.

    Uses PostgreSQL full-text search (tsvector/tsquery) when connected to PostgreSQL,
    and falls back to case-insensitive LIKE for other dialects (e.g. SQLite in tests).
    """
    try:
        is_pg = db.get_bind().dialect.name == "postgresql"
    except Exception:
        is_pg = False

    if is_pg:
        search_text = func.concat_ws(
            " ",
            func.coalesce(ContentItem.title, ""),
            func.coalesce(ContentItem.summary, ""),
            func.coalesce(ContentItem.annotation, ""),
            func.coalesce(ContentItem.description, ""),
        )
        return func.to_tsvector("simple", search_text).op("@@")(
            func.plainto_tsquery("simple", q)
        )

    pattern = f"%{q}%"
    return or_(
        ContentItem.title.ilike(pattern),
        ContentItem.summary.ilike(pattern),
        ContentItem.annotation.ilike(pattern),
        ContentItem.description.ilike(pattern),
    )


def list_content_items(
    db: Session,
    q: str | None = None,
    author: str | None = None,
    content_type: str | None = None,
    language: str | None = None,
    media_format: str | None = None,
    has_text: bool | None = None,
    metadata_quality: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[ContentItem], int]:
    """Return a paginated page of content items and the total matching count.

    Pagination is performed at the database level (SQL LIMIT/OFFSET + COUNT).
    """
    filters = [ContentItem.is_deleted.is_(False)]

    normalized_query = (q or "").strip()
    if normalized_query:
        filters.append(_build_text_search_clause(db, normalized_query))

    normalized_author = (author or "").strip().lower()

    normalized_content_type = (content_type or "").strip()
    if normalized_content_type:
        filters.append(ContentItem.content_type == normalized_content_type)

    normalized_language = (language or "").strip().lower()
    if normalized_language:
        filters.append(func.lower(ContentItem.language) == normalized_language)

    normalized_media_format = (media_format or "").strip().lower()
    if normalized_media_format:
        filters.append(
            ContentItem.content_files.any(
                func.lower(ContentFile.media_format) == normalized_media_format
            )
        )

    if has_text is not None:
        filters.append(ContentItem.has_text.is_(has_text))

    normalized_metadata_quality = (metadata_quality or "").strip()
    if normalized_metadata_quality:
        filters.append(ContentItem.metadata_quality == normalized_metadata_quality)

    if normalized_author:
        filtered_items_stmt = (
            select(ContentItem)
            .where(*filters)
            .options(selectinload(ContentItem.content_files))
            .order_by(ContentItem.title.asc())
        )
        filtered_items = [
            item
            for item in db.scalars(filtered_items_stmt)
            if normalized_author in " ".join(
                contributor.display_name.casefold()
                for contributor in _extract_contributors(_read_primary_file_raw_metadata(item))
            )
        ]
        total = len(filtered_items)
        return filtered_items[offset : offset + limit], total

    count_stmt = select(func.count()).select_from(ContentItem).where(*filters)
    total: int = db.scalar(count_stmt) or 0

    data_stmt = (
        select(ContentItem)
        .where(*filters)
        .options(selectinload(ContentItem.content_files))
        .order_by(ContentItem.title.asc())
        .limit(limit)
        .offset(offset)
    )
    items = list(db.scalars(data_stmt))
    return items, total


def get_content_item(db: Session, content_item_id: UUID) -> ContentItem | None:
    stmt = select(ContentItem).where(
        ContentItem.id == content_item_id,
        ContentItem.is_deleted.is_(False),
    ).options(
        selectinload(ContentItem.content_files),
        selectinload(ContentItem.content_texts).selectinload(ContentText.source_file),
        selectinload(ContentItem.text_chunks),
    )
    return db.scalar(stmt)


def get_text_status(model: ContentItem) -> TextStatusDto:
    embedding_status = derive_embedding_status(model.text_chunks, model.has_text)
    prepared_segment_count = len(model.text_chunks)
    return TextStatusDto(
        content_item_id=model.id,
        has_text=model.has_text,
        prepared_segment_count=prepared_segment_count,
        chunk_count=prepared_segment_count,
        embedding_status=embedding_status,
        text_storage_strategy="metadata-only",
    )


def derive_embedding_status(text_chunks: list[TextChunk], has_text: bool) -> str:
    if not has_text:
        return "not-indexed"
    if not text_chunks:
        return "pending"
    statuses = {chunk.embedding_status for chunk in text_chunks}
    if statuses == {"ready"}:
        return "ready"
    if "error" in statuses:
        return "error"
    if statuses <= {"pending", "skipped"}:
        return "pending"
    return "partial"
