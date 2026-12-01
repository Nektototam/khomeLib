"""Catalog query service for content items, facets, and reader text status."""

from __future__ import annotations

import re
from time import perf_counter
from typing import Any
from uuid import UUID

from sqlalchemy import Text, and_, cast, func, or_, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.sql.elements import ClauseElement

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.schemas.content_items import ContentItemsFacetsDto, TextStatusDto
from app.services.catalog_facets import (
    AUTHOR_FACET_SUGGESTION_LIMIT,
    SERIES_FACET_SUGGESTION_LIMIT,
    empty_content_item_facets,
    filter_and_build_facets,
)
from app.services.catalog_metadata import (
    _author_query_matches_name,
    _canonical_series_keys,
    _content_item_series_sort_fields,
    _series_query_matches_name,
    get_primary_file,
    get_reader_type,
    to_card_dto,
    to_detail_dto,
    to_file_dto,
)

__all__ = [
    "AUTHOR_FACET_SUGGESTION_LIMIT",
    "SERIES_FACET_SUGGESTION_LIMIT",
    "CatalogListDiagnostics",
    "CatalogQueryTimeoutError",
    "_author_query_matches_name",
    "_canonical_series_keys",
    "_series_query_matches_name",
    "get_content_item",
    "get_preferred_content_text_record",
    "get_primary_file",
    "get_reader_type",
    "get_text_status",
    "list_content_items",
    "to_card_dto",
    "to_detail_dto",
    "to_file_dto",
]

# Legacy alias preserved for callers/tests inspecting catalog text projection.
searchable_metadata_text = ContentItem.searchable_metadata_text


class CatalogQueryTimeoutError(RuntimeError):
    """Raised when the database cancels an overly expensive catalog query."""


from dataclasses import dataclass  # noqa: E402


@dataclass(slots=True)
class CatalogListDiagnostics:
    total_ms: float
    db_fetch_ms: float
    in_memory_filter_ms: float
    facet_build_ms: float
    matched_items: int
    scanned_items: int


def _is_statement_timeout_error(exc: DBAPIError) -> bool:
    error_text = str(getattr(exc, "orig", exc)).casefold()
    return "statement timeout" in error_text or "querycanceled" in error_text


def _raise_catalog_timeout_if_needed(exc: DBAPIError) -> None:
    if _is_statement_timeout_error(exc):
        raise CatalogQueryTimeoutError(
            "Catalog query timed out before the database could finish processing it."
        ) from exc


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
        search_text = func.coalesce(ContentItem.searchable_metadata_text, "")
        return func.to_tsvector("simple", search_text).op("@@")(
            func.plainto_tsquery("simple", q)
        )

    pattern = f"%{q}%"
    return or_(
        ContentItem.searchable_metadata_text.ilike(pattern),
        ContentItem.title.ilike(pattern),
        ContentItem.summary.ilike(pattern),
        ContentItem.annotation.ilike(pattern),
        ContentItem.description.ilike(pattern),
    )


def _build_prefix_text_search_clause(db: Session, term: str) -> ClauseElement:
    stripped_term = term.strip()
    try:
        is_pg = db.get_bind().dialect.name == "postgresql"
    except Exception:
        is_pg = False

    tokens = re.findall(r"\w+", stripped_term, flags=re.UNICODE)
    if is_pg and tokens:
        search_text = func.coalesce(ContentItem.searchable_metadata_text, "")
        prefix_query = " & ".join(f"{token}:*" for token in tokens)
        return func.to_tsvector("simple", search_text).op("@@")(
            func.to_tsquery("simple", prefix_query)
        )

    match_terms = tokens or [stripped_term]
    return and_(
        *(
            or_(
                ContentItem.searchable_metadata_text.ilike(f"%{token}%"),
                ContentItem.title.ilike(f"%{token}%"),
                ContentItem.summary.ilike(f"%{token}%"),
                ContentItem.annotation.ilike(f"%{token}%"),
                ContentItem.description.ilike(f"%{token}%"),
            )
            for token in match_terms
        )
    )


def _build_raw_metadata_prefilter_clause(term: str) -> ClauseElement:
    tokens = re.findall(r"\w+", term, flags=re.UNICODE) or [term]
    return and_(
        *(
            ContentItem.content_files.any(
                cast(ContentFile.raw_metadata_json, Text).ilike(f"%{token}%")
            )
            for token in tokens
        )
    )


def _build_metadata_prefilter_clause(db: Session, term: str) -> ClauseElement:
    stripped_term = term.strip()
    try:
        is_pg = db.get_bind().dialect.name == "postgresql"
    except Exception:
        is_pg = False

    searchable_projection_match = _build_prefix_text_search_clause(db, stripped_term)
    if is_pg:
        return searchable_projection_match

    raw_metadata_match = _build_raw_metadata_prefilter_clause(stripped_term)
    return or_(
        and_(ContentItem.searchable_metadata_text.is_not(None), searchable_projection_match),
        and_(ContentItem.searchable_metadata_text.is_(None), raw_metadata_match),
    )


def _build_sql_media_format_clause(normalized_media_format: str) -> ClauseElement:
    return or_(
        ContentItem.content_files.any(
            and_(
                ContentFile.is_primary.is_(True),
                func.lower(func.coalesce(ContentFile.media_format, "")) == normalized_media_format,
            )
        ),
        and_(
            ~ContentItem.content_files.any(ContentFile.is_primary.is_(True)),
            ContentItem.content_files.any(
                and_(
                    ContentFile.is_available.is_(True),
                    func.lower(func.coalesce(ContentFile.media_format, ""))
                    == normalized_media_format,
                )
            ),
        ),
        and_(
            ~ContentItem.content_files.any(ContentFile.is_primary.is_(True)),
            ~ContentItem.content_files.any(ContentFile.is_available.is_(True)),
            ContentItem.content_files.any(
                func.lower(func.coalesce(ContentFile.media_format, "")) == normalized_media_format
            ),
        ),
    )


def list_content_items(
    db: Session,
    q: str | None = None,
    author: str | None = None,
    series: str | None = None,
    genre: str | None = None,
    publication_year: int | None = None,
    content_type: str | None = None,
    language: str | None = None,
    media_format: str | None = None,
    has_text: bool | None = None,
    metadata_quality: str | None = None,
    limit: int = 20,
    offset: int = 0,
    *,
    include_facets: bool = True,
) -> tuple[
    list[ContentItem],
    int,
    ContentItemsFacetsDto,
    CatalogListDiagnostics,
]:
    """Return a paginated page of content items and the total matching count.

    Uses direct SQL count + pagination whenever refinement facets are unnecessary
    and no JSON-only metadata filter (`author`, `series`, `genre`) requires in-memory
    matching; otherwise performs single-pass extraction and facet aggregation.
    """
    filters: list[Any] = [ContentItem.is_deleted.is_(False)]

    normalized_query = (q or "").strip()
    if normalized_query:
        filters.append(_build_text_search_clause(db, normalized_query))

    normalized_author = (author or "").strip().casefold()
    normalized_series = (series or "").strip().casefold()
    normalized_genre = (genre or "").strip().casefold()

    coarse_metadata_prefilters = [
        value.strip()
        for value in (author, series, genre)
        if value is not None and value.strip()
    ]
    bind = db.get_bind()
    if bind.dialect.name != "sqlite":
        for prefilter in coarse_metadata_prefilters:
            filters.append(_build_metadata_prefilter_clause(db, prefilter))

    normalized_content_type = (content_type or "").strip()
    if normalized_content_type:
        filters.append(ContentItem.content_type == normalized_content_type)

    normalized_language = (language or "").strip().casefold()
    normalized_media_format = (media_format or "").strip().casefold()

    if has_text is not None:
        filters.append(ContentItem.has_text.is_(has_text))

    normalized_metadata_quality = (metadata_quality or "").strip()
    if normalized_metadata_quality:
        filters.append(ContentItem.metadata_quality == normalized_metadata_quality)

    include_refinement_facets = include_facets and any(
        [
            bool(normalized_query),
            bool(normalized_author),
            bool(normalized_series),
            bool(normalized_genre),
            publication_year is not None,
            bool(normalized_content_type),
            bool(normalized_language),
            bool(normalized_media_format),
            has_text is not None,
            bool(normalized_metadata_quality),
        ]
    )
    has_json_metadata_filters = bool(normalized_author or normalized_series or normalized_genre)

    overall_started_at = perf_counter()
    if not include_refinement_facets and not has_json_metadata_filters:
        sql_filters = list(filters)
        if publication_year is not None:
            sql_filters.append(ContentItem.publication_year == publication_year)
        if normalized_language:
            sql_filters.append(
                func.lower(func.coalesce(ContentItem.language, "")) == normalized_language
            )
        if normalized_media_format:
            sql_filters.append(_build_sql_media_format_clause(normalized_media_format))

        count_stmt = select(func.count()).select_from(ContentItem).where(*sql_filters)
        page_stmt = (
            select(ContentItem)
            .where(*sql_filters)
            .options(selectinload(ContentItem.content_files))
            .order_by(ContentItem.title.asc())
            .offset(offset)
            .limit(limit)
        )
        db_fetch_started_at = perf_counter()
        try:
            total = int(db.scalar(count_stmt) or 0)
            page_items = list(db.scalars(page_stmt))
        except DBAPIError as exc:
            _raise_catalog_timeout_if_needed(exc)
            raise
        db_fetch_ms = (perf_counter() - db_fetch_started_at) * 1000
        total_ms = (perf_counter() - overall_started_at) * 1000
        diagnostics = CatalogListDiagnostics(
            total_ms=total_ms,
            db_fetch_ms=db_fetch_ms,
            in_memory_filter_ms=0.0,
            facet_build_ms=0.0,
            matched_items=total,
            scanned_items=len(page_items),
        )
        return page_items, total, empty_content_item_facets(), diagnostics

    data_stmt = (
        select(ContentItem)
        .where(*filters)
        .options(selectinload(ContentItem.content_files))
        .order_by(ContentItem.title.asc())
    )
    db_fetch_started_at = perf_counter()
    try:
        base_items = list(db.scalars(data_stmt))
    except DBAPIError as exc:
        _raise_catalog_timeout_if_needed(exc)
        raise
    db_fetch_ms = (perf_counter() - db_fetch_started_at) * 1000

    facet_started_at = perf_counter()
    matching_items, facets, matching_series_names = filter_and_build_facets(
        base_items,
        include_refinement_facets=include_refinement_facets,
        normalized_author=normalized_author,
        normalized_series=normalized_series,
        normalized_genre=normalized_genre,
        publication_year=publication_year,
        normalized_language=normalized_language,
        normalized_media_format=normalized_media_format,
    )
    in_memory_elapsed_ms = (perf_counter() - facet_started_at) * 1000

    if normalized_author or normalized_series:
        canonical_series_keys = _canonical_series_keys(matching_series_names)
        matching_items.sort(
            key=lambda item: _content_item_series_sort_fields(item, canonical_series_keys)
        )

    total = len(matching_items)
    total_ms = (perf_counter() - overall_started_at) * 1000
    diagnostics = CatalogListDiagnostics(
        total_ms=total_ms,
        db_fetch_ms=db_fetch_ms,
        in_memory_filter_ms=in_memory_elapsed_ms,
        facet_build_ms=in_memory_elapsed_ms if include_refinement_facets else 0.0,
        matched_items=total,
        scanned_items=len(base_items),
    )
    return matching_items[offset : offset + limit], total, facets, diagnostics


def get_content_item(db: Session, content_item_id: UUID) -> ContentItem | None:
    stmt = (
        select(ContentItem)
        .where(
            ContentItem.id == content_item_id,
            ContentItem.is_deleted.is_(False),
        )
        .options(
            selectinload(ContentItem.content_files),
            selectinload(ContentItem.content_texts).selectinload(ContentText.source_file),
        )
    )
    return db.scalar(stmt)


def get_text_status(model: ContentItem) -> TextStatusDto:
    preferred_text = get_preferred_content_text_record(model)
    reader_status = "ready" if model.has_text else "pending"
    return TextStatusDto(
        content_item_id=model.id,
        has_text=model.has_text,
        reader_status=reader_status,
        char_count=preferred_text.char_count if preferred_text is not None else 0,
        extraction_method=(
            preferred_text.extraction_method if preferred_text is not None else None
        ),
        text_storage_strategy="metadata-plus-runtime",
    )


def get_preferred_content_text_record(model: ContentItem) -> ContentText | None:
    if not model.content_texts:
        return None

    primary_file = get_primary_file(model)
    if primary_file is not None:
        for content_text in model.content_texts:
            if content_text.source_file_id == primary_file.id:
                return content_text

    return model.content_texts[0]
