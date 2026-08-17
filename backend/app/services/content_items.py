from __future__ import annotations

import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass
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
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    ContentItemsFacetsDto,
    ContributorDto,
    FacetBucketDto,
    PrimaryFileDto,
    TextStatusDto,
)
from app.services import content_files as content_files_service

AUTHOR_FACET_SUGGESTION_LIMIT = 25
SERIES_FACET_SUGGESTION_LIMIT = 25
_PERSON_NAME_TOKEN_RE = re.compile(r"\w+", flags=re.UNICODE)
_SERIES_ANNOTATION_RE = re.compile(r"\[[^\]]*\]|\([^)]*\)")


class CatalogQueryTimeoutError(RuntimeError):
    """Raised when the database cancels an overly expensive catalog query."""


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


def _empty_content_item_facets() -> ContentItemsFacetsDto:
    return ContentItemsFacetsDto(
        authors=[],
        series=[],
        genres=[],
        years=[],
        languages=[],
        formats=[],
    )


def to_file_dto(model: ContentFile) -> ContentFileDto:
    return ContentFileDto(
        id=model.id,
        storage_root_id=model.storage_root_id,
        file_name=model.file_name,
        media_format=model.media_format,
        mime_type=model.mime_type,
        is_primary=model.is_primary,
        is_available=content_files_service.is_download_available(model),
        downloads_url=f"/api/v1/content-files/{model.id}/downloads",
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


def _coerce_positive_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value > 0 else None
    if isinstance(value, float):
        if value.is_integer() and value > 0:
            return int(value)
        return None
    if isinstance(value, str):
        normalized = value.strip()
        if not normalized:
            return None
        try:
            parsed = int(normalized)
        except ValueError:
            return None
        return parsed if parsed > 0 else None
    return None


def _build_person_id(display_name: str) -> UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, f"khomelib-author:{display_name.casefold()}")


def _extract_contributors(raw_metadata: dict[str, Any]) -> list[ContributorDto]:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict) and isinstance(bibliographic.get("contributors"), list):
        raw_contributors = bibliographic.get("contributors")
    else:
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
    bibliographic = raw_metadata.get("bibliographic")
    raw_series = (
        bibliographic.get("series")
        if isinstance(bibliographic, dict)
        else raw_metadata.get("series")
    )
    if isinstance(raw_series, dict):
        return (
            _coerce_string(raw_series.get("name")),
            _coerce_float(raw_series.get("position") or raw_series.get("number")),
        )

    return (
        _coerce_string(raw_metadata.get("seriesName") or raw_series),
        _coerce_float(raw_metadata.get("seriesPosition") or raw_metadata.get("seriesNumber")),
    )


def _extract_original_title(raw_metadata: dict[str, Any]) -> str | None:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict):
        titles = bibliographic.get("titles")
        if isinstance(titles, dict):
            return _coerce_string(titles.get("original"))
    return _coerce_string(raw_metadata.get("originalTitle"))


def _extract_bibliographic_strings(raw_metadata: dict[str, Any], key: str) -> list[str]:
    bibliographic = raw_metadata.get("bibliographic")
    values = bibliographic.get(key) if isinstance(bibliographic, dict) else raw_metadata.get(key)
    if not isinstance(values, list):
        return []

    items: list[str] = []
    seen: set[str] = set()
    for value in values:
        if isinstance(value, dict):
            normalized = _coerce_string(
                value.get("label") or value.get("value") or value.get("name")
            )
        else:
            normalized = _coerce_string(value)
        if normalized is None:
            continue
        folded = normalized.casefold()
        if folded in seen:
            continue
        seen.add(folded)
        items.append(normalized)
    return items


def _extract_identifiers(raw_metadata: dict[str, Any]) -> list[dict[str, str]]:
    bibliographic = raw_metadata.get("bibliographic")
    raw_identifiers = (
        bibliographic.get("identifiers")
        if isinstance(bibliographic, dict)
        else raw_metadata.get("identifiers")
    )
    if not isinstance(raw_identifiers, list):
        return []

    identifiers: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for item in raw_identifiers:
        if not isinstance(item, dict):
            continue
        scheme = _coerce_string(item.get("scheme"))
        value = _coerce_string(item.get("value"))
        if scheme is None or value is None:
            continue
        key = (scheme.casefold(), value.casefold())
        if key in seen:
            continue
        seen.add(key)
        identifiers.append({"scheme": scheme, "value": value})
    return identifiers


def _extract_source_language(raw_metadata: dict[str, Any]) -> str | None:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict):
        languages = bibliographic.get("languages")
        if isinstance(languages, dict):
            return _coerce_string(languages.get("source"))
    return _coerce_string(raw_metadata.get("sourceLanguage"))


def _extract_publisher(raw_metadata: dict[str, Any]) -> str | None:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict):
        return _coerce_string(bibliographic.get("publisher"))
    return _coerce_string(raw_metadata.get("publisher"))


def _extract_raw_publication_date(raw_metadata: dict[str, Any]) -> str | None:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict):
        publication = bibliographic.get("publication")
        if isinstance(publication, dict):
            return _coerce_string(publication.get("rawDate"))
    return _coerce_string(raw_metadata.get("rawPublicationDate"))


def _extract_page_count(raw_metadata: dict[str, Any]) -> int | None:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict):
        publication = bibliographic.get("publication")
        if isinstance(publication, dict):
            for key in ("pageCount", "pages", "page_count"):
                page_count = _coerce_positive_int(publication.get(key))
                if page_count is not None:
                    return page_count

        for key in ("pageCount", "pages", "page_count"):
            page_count = _coerce_positive_int(bibliographic.get(key))
            if page_count is not None:
                return page_count

    for key in ("pageCount", "pages", "page_count"):
        page_count = _coerce_positive_int(raw_metadata.get(key))
        if page_count is not None:
            return page_count

    return None


def _extract_raw_metadata_excerpt(raw_metadata: dict[str, Any]) -> dict[str, Any] | None:
    bibliographic = raw_metadata.get("bibliographic")
    if isinstance(bibliographic, dict):
        return bibliographic
    return raw_metadata or None


def _build_facet_buckets(
    values: list[str],
    *,
    match_query: str = "",
    limit: int | None = None,
    sort_key: Callable[[FacetBucketDto], tuple[Any, ...]] | None = None,
    matches: Callable[[str, str], bool] | None = None,
) -> list[FacetBucketDto]:
    counts: dict[str, FacetBucketDto] = {}
    normalized_query = match_query.strip().casefold()

    for value in values:
        trimmed = value.strip()
        if not trimmed:
            continue

        normalized = trimmed.casefold()
        if normalized_query:
            if matches is not None:
                if not matches(normalized_query, trimmed):
                    continue
            elif normalized_query not in normalized:
                continue

        current = counts.get(normalized)
        counts[normalized] = FacetBucketDto(
            value=normalized,
            label=current.label if current is not None else trimmed,
            count=(current.count if current is not None else 0) + 1,
        )

    buckets = list(counts.values())
    if sort_key is None:
        buckets.sort(key=lambda bucket: (-bucket.count, bucket.label.casefold()))
    else:
        buckets.sort(key=sort_key)

    if limit is not None:
        return buckets[:limit]

    return buckets


def _tokenize_person_name(value: str) -> list[str]:
    return _PERSON_NAME_TOKEN_RE.findall(value.casefold())


def _author_query_matches_name(normalized_author: str, display_name: str) -> bool:
    """Return True when every query token belongs to this one person name.

    "Глен Кук" matches "Глен Чарльз Кук" because both tokens appear in that
    name. It does not match a book that only has "Глен Смит" and "Джон Кук"
    as separate contributors.
    """
    query_tokens = _tokenize_person_name(normalized_author)
    if not query_tokens:
        return normalized_author in display_name.casefold()

    name_tokens = _tokenize_person_name(display_name)
    if not name_tokens:
        return normalized_author in display_name.casefold()

    return all(
        any(name_token.startswith(query_token) for name_token in name_tokens)
        for query_token in query_tokens
    )


def _normalize_series_label(value: str) -> str:
    folded = value.casefold().replace("ё", "е")
    folded = _SERIES_ANNOTATION_RE.sub(" ", folded)
    return " ".join(_PERSON_NAME_TOKEN_RE.findall(folded))


def _series_query_matches_name(normalized_series: str, series_name: str) -> bool:
    """Return True when the series query covers this series label.

    Bracket annotations like "[Кук]" are ignored, so "Черный отряд" matches
    "Черный отряд [Кук]". Query tokens still have to appear in that one label.
    """
    query_tokens = _tokenize_person_name(_normalize_series_label(normalized_series))
    name_tokens = _tokenize_person_name(_normalize_series_label(series_name))
    if not query_tokens:
        normalized_query = _normalize_series_label(normalized_series)
        return bool(normalized_query) and normalized_query in _normalize_series_label(series_name)
    if not name_tokens:
        return False
    return all(
        any(name_token.startswith(query_token) for name_token in name_tokens)
        for query_token in query_tokens
    )


def _can_merge_series_keys(short_key: str, long_key: str) -> bool:
    if not short_key or short_key == long_key or len(short_key) >= len(long_key):
        return False
    short_tokens = [token for token in short_key.split(" ") if token]
    long_tokens = [token for token in long_key.split(" ") if token]
    if not short_tokens or not long_tokens:
        return False
    covered = all(
        any(
            long_token.startswith(short_token) or short_token.startswith(long_token)
            for long_token in long_tokens
        )
        for short_token in short_tokens
    )
    if not covered:
        return False
    return len(short_tokens) >= 2 or any(len(token) >= 5 for token in short_tokens)


def _canonical_series_keys(series_names: list[str]) -> dict[str, str]:
    buckets: dict[str, list[str]] = {}
    for name in series_names:
        if not name:
            continue
        key = _normalize_series_label(name)
        if not key:
            continue
        buckets.setdefault(key, []).append(name)

    parent = {key: key for key in buckets}

    def find(key: str) -> str:
        current = parent.get(key, key)
        if current != key:
            root = find(current)
            parent[key] = root
            return root
        return key

    for short_key in sorted(buckets, key=len):
        hosts = [long_key for long_key in buckets if _can_merge_series_keys(short_key, long_key)]
        if not hosts:
            continue
        hosts.sort(key=lambda key: (-len(buckets[key]), -len(key)))
        parent[find(short_key)] = find(hosts[0])

    mapping: dict[str, str] = {}
    for key, names in buckets.items():
        root = find(key)
        for name in names:
            mapping[name] = root
    return mapping


def _content_item_series_sort_fields(
    item: ContentItem,
    canonical_series_keys: dict[str, str],
) -> tuple[int, str, int, str, float, str]:
    language = (item.language or "").casefold()
    if language == "ru":
        language_rank = 0
    elif language:
        language_rank = 1
    else:
        language_rank = 2

    series_name, position = _extract_series_metadata(_read_primary_file_raw_metadata(item))
    series_key = canonical_series_keys.get(series_name or "") or _normalize_series_label(
        series_name or ""
    )
    return (
        language_rank,
        language,
        0 if series_key else 1,
        series_key,
        float(position) if position is not None else float("inf"),
        (item.title or "").casefold(),
    )


def _matches_selected_filters(
    item: ContentItem,
    *,
    normalized_author: str,
    normalized_series: str,
    normalized_genre: str,
    publication_year: int | None,
    normalized_language: str,
    normalized_media_format: str,
    excluded_filters: set[str] | None = None,
) -> bool:
    excluded_filters = excluded_filters or set()
    raw_metadata = _read_primary_file_raw_metadata(item)

    if "author" not in excluded_filters and normalized_author:
        if not any(
            _author_query_matches_name(normalized_author, contributor.display_name)
            for contributor in _extract_contributors(raw_metadata)
        ):
            return False

    if "series" not in excluded_filters and normalized_series:
        series_name, _ = _extract_series_metadata(raw_metadata)
        if not _series_query_matches_name(normalized_series, series_name or ""):
            return False

    if "genre" not in excluded_filters and normalized_genre:
        genres = _extract_bibliographic_strings(raw_metadata, "genres")
        if not any(normalized_genre in value.casefold() for value in genres):
            return False

    if "publication_year" not in excluded_filters and publication_year is not None:
        if item.publication_year != publication_year:
            return False

    if "language" not in excluded_filters and normalized_language:
        if (item.language or "").casefold() != normalized_language:
            return False

    if "media_format" not in excluded_filters and normalized_media_format:
        primary_file = get_primary_file(item)
        if (primary_file.media_format if primary_file is not None else "") is None:
            return False
        if ((primary_file.media_format or "").casefold()) != normalized_media_format:
            return False

    return True


def _collect_content_item_facet_values(
    items: list[ContentItem],
) -> tuple[list[str], list[str], list[str], list[str], list[str], list[str]]:
    authors: list[str] = []
    series: list[str] = []
    genres: list[str] = []
    years: list[str] = []
    languages: list[str] = []
    formats: list[str] = []

    for item in items:
        raw_metadata = _read_primary_file_raw_metadata(item)
        contributors = _extract_contributors(raw_metadata)
        author_contributors = [
            contributor for contributor in contributors if contributor.role == "author"
        ]
        visible_contributors = author_contributors or contributors
        authors.extend(contributor.display_name for contributor in visible_contributors)

        series_name, _ = _extract_series_metadata(raw_metadata)
        if series_name is not None:
            series.append(series_name)

        genres.extend(_extract_bibliographic_strings(raw_metadata, "genres"))

        if item.publication_year is not None:
            years.append(str(item.publication_year))

        if item.language is not None:
            languages.append(item.language)

        primary_file = get_primary_file(item)
        if primary_file is not None and primary_file.media_format is not None:
            formats.append(primary_file.media_format)

    return authors, series, genres, years, languages, formats


def _build_content_item_facets(
    items: list[ContentItem],
    *,
    include_refinement_facets: bool,
    normalized_author: str,
    normalized_series: str,
    normalized_genre: str,
    publication_year: int | None,
    normalized_language: str,
    normalized_media_format: str,
) -> ContentItemsFacetsDto:
    author_values: list[str] = []
    if include_refinement_facets:
        author_values, _, _, _, _, _ = _collect_content_item_facet_values(
            [
                item
                for item in items
                if _matches_selected_filters(
                    item,
                    normalized_author=normalized_author,
                    normalized_series=normalized_series,
                    normalized_genre=normalized_genre,
                    publication_year=publication_year,
                    normalized_language=normalized_language,
                    normalized_media_format=normalized_media_format,
                    excluded_filters={"author"},
                )
            ]
        )

    series_values: list[str] = []
    if include_refinement_facets:
        _, series_values, _, _, _, _ = _collect_content_item_facet_values(
            [
                item
                for item in items
                if _matches_selected_filters(
                    item,
                    normalized_author=normalized_author,
                    normalized_series=normalized_series,
                    normalized_genre=normalized_genre,
                    publication_year=publication_year,
                    normalized_language=normalized_language,
                    normalized_media_format=normalized_media_format,
                    excluded_filters={"series"},
                )
            ]
        )

    genre_values: list[str] = []
    year_values: list[str] = []
    language_values: list[str] = []
    format_values: list[str] = []
    if include_refinement_facets:
        _, _, genre_values, _, _, _ = _collect_content_item_facet_values(
            [
                item
                for item in items
                if _matches_selected_filters(
                    item,
                    normalized_author=normalized_author,
                    normalized_series=normalized_series,
                    normalized_genre=normalized_genre,
                    publication_year=publication_year,
                    normalized_language=normalized_language,
                    normalized_media_format=normalized_media_format,
                    excluded_filters={"genre"},
                )
            ]
        )
        _, _, _, year_values, _, _ = _collect_content_item_facet_values(
            [
                item
                for item in items
                if _matches_selected_filters(
                    item,
                    normalized_author=normalized_author,
                    normalized_series=normalized_series,
                    normalized_genre=normalized_genre,
                    publication_year=publication_year,
                    normalized_language=normalized_language,
                    normalized_media_format=normalized_media_format,
                    excluded_filters={"publication_year"},
                )
            ]
        )
        _, _, _, _, language_values, _ = _collect_content_item_facet_values(
            [
                item
                for item in items
                if _matches_selected_filters(
                    item,
                    normalized_author=normalized_author,
                    normalized_series=normalized_series,
                    normalized_genre=normalized_genre,
                    publication_year=publication_year,
                    normalized_language=normalized_language,
                    normalized_media_format=normalized_media_format,
                    excluded_filters={"language"},
                )
            ]
        )
        _, _, _, _, _, format_values = _collect_content_item_facet_values(
            [
                item
                for item in items
                if _matches_selected_filters(
                    item,
                    normalized_author=normalized_author,
                    normalized_series=normalized_series,
                    normalized_genre=normalized_genre,
                    publication_year=publication_year,
                    normalized_language=normalized_language,
                    normalized_media_format=normalized_media_format,
                    excluded_filters={"media_format"},
                )
            ]
        )

    return ContentItemsFacetsDto(
        authors=_build_facet_buckets(
            author_values,
            match_query=normalized_author,
            limit=AUTHOR_FACET_SUGGESTION_LIMIT,
            matches=_author_query_matches_name,
        ),
        series=_build_facet_buckets(
            series_values,
            match_query=normalized_series,
            limit=SERIES_FACET_SUGGESTION_LIMIT,
            matches=_series_query_matches_name,
        ),
        genres=_build_facet_buckets(genre_values),
        years=_build_facet_buckets(
            year_values,
            sort_key=lambda bucket: (-int(bucket.label), bucket.label.casefold()),
        ),
        languages=_build_facet_buckets(language_values),
        formats=_build_facet_buckets(format_values),
    )


def to_card_dto(model: ContentItem) -> ContentItemCardDto:
    primary_file = get_primary_file(model)
    raw_metadata = _read_primary_file_raw_metadata(model)
    contributors = _extract_contributors(raw_metadata)
    series_name, series_position = _extract_series_metadata(raw_metadata)
    genres = _extract_bibliographic_strings(raw_metadata, "genres")
    keywords = _extract_bibliographic_strings(raw_metadata, "keywords")
    identifiers = _extract_identifiers(raw_metadata)

    return ContentItemCardDto(
        id=model.id,
        content_type=model.content_type,
        title=model.title,
        original_title=_extract_original_title(raw_metadata),
        language=model.language,
        publication_year=model.publication_year,
        summary=model.summary,
        has_text=model.has_text,
        has_cover=model.has_cover,
        metadata_quality=model.metadata_quality,
        contributors=contributors,
        genres=genres,
        keywords=keywords,
        series_name=series_name,
        series_position=series_position,
        identifiers=identifiers,
        file_size_bytes=(primary_file.file_size_bytes if primary_file is not None else None),
        page_count=_extract_page_count(raw_metadata),
        search_scope="catalog-metadata",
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
    raw_metadata = _read_primary_file_raw_metadata(model)
    contributors = _extract_contributors(raw_metadata)
    genres = _extract_bibliographic_strings(raw_metadata, "genres")
    keywords = _extract_bibliographic_strings(raw_metadata, "keywords")
    series_name, series_position = _extract_series_metadata(raw_metadata)
    return ContentItemDetailDto(
        id=model.id,
        content_type=model.content_type,
        title=model.title,
        original_title=_extract_original_title(raw_metadata),
        language=model.language,
        publication_year=model.publication_year,
        summary=model.summary,
        annotation=model.annotation,
        description=model.description,
        metadata_quality=model.metadata_quality,
        contributors=contributors,
        genres=genres,
        keywords=keywords,
        series_name=series_name,
        series_position=series_position,
        source_language=_extract_source_language(raw_metadata),
        publisher=_extract_publisher(raw_metadata),
        identifiers=_extract_identifiers(raw_metadata),
        file_size_bytes=(
            get_primary_file(model).file_size_bytes
            if get_primary_file(model) is not None
            else None
        ),
        page_count=_extract_page_count(raw_metadata),
        raw_publication_date=_extract_raw_publication_date(raw_metadata),
        raw_metadata_excerpt=_extract_raw_metadata_excerpt(raw_metadata),
        search_scope="catalog-metadata",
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

    if is_pg:
        tokens = re.findall(r"\w+", stripped_term, flags=re.UNICODE)
        if tokens:
            search_text = func.coalesce(ContentItem.searchable_metadata_text, "")
            prefix_query = " & ".join(f"{token}:*" for token in tokens)
            return func.to_tsvector("simple", search_text).op("@@")(
                func.to_tsquery("simple", prefix_query)
            )

    tokens = re.findall(r"\w+", stripped_term, flags=re.UNICODE)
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
) -> tuple[
    list[ContentItem],
    int,
    ContentItemsFacetsDto,
    CatalogListDiagnostics,
]:
    """Return a paginated page of content items and the total matching count.

    Pagination is applied after the filtered result set is assembled so the same base
    result set can power self-excluding sidebar facet counts.
    """
    filters = [ContentItem.is_deleted.is_(False)]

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

    include_refinement_facets = any(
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

    overall_started_at = perf_counter()
    if not include_refinement_facets:
        count_stmt = select(func.count()).select_from(ContentItem).where(*filters)
        page_stmt = (
            select(ContentItem)
            .where(*filters)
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
        return page_items, total, _empty_content_item_facets(), diagnostics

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

    in_memory_filter_started_at = perf_counter()
    matching_items = [
        item
        for item in base_items
        if _matches_selected_filters(
            item,
            normalized_author=normalized_author,
            normalized_series=normalized_series,
            normalized_genre=normalized_genre,
            publication_year=publication_year,
            normalized_language=normalized_language,
            normalized_media_format=normalized_media_format,
        )
    ]
    in_memory_filter_ms = (perf_counter() - in_memory_filter_started_at) * 1000

    if normalized_author or normalized_series:
        canonical_series_keys = _canonical_series_keys(
            [
                _extract_series_metadata(_read_primary_file_raw_metadata(item))[0] or ""
                for item in matching_items
            ]
        )
        matching_items.sort(
            key=lambda item: _content_item_series_sort_fields(item, canonical_series_keys)
        )

    total = len(matching_items)
    facet_build_started_at = perf_counter()
    facets = _build_content_item_facets(
        base_items,
        include_refinement_facets=include_refinement_facets,
        normalized_author=normalized_author,
        normalized_series=normalized_series,
        normalized_genre=normalized_genre,
        publication_year=publication_year,
        normalized_language=normalized_language,
        normalized_media_format=normalized_media_format,
    )
    facet_build_ms = (perf_counter() - facet_build_started_at) * 1000
    total_ms = (perf_counter() - overall_started_at) * 1000
    diagnostics = CatalogListDiagnostics(
        total_ms=total_ms,
        db_fetch_ms=db_fetch_ms,
        in_memory_filter_ms=in_memory_filter_ms,
        facet_build_ms=facet_build_ms,
        matched_items=total,
        scanned_items=len(base_items),
    )
    return matching_items[offset: offset + limit], total, facets, diagnostics


def get_content_item(db: Session, content_item_id: UUID) -> ContentItem | None:
    stmt = select(ContentItem).where(
        ContentItem.id == content_item_id,
        ContentItem.is_deleted.is_(False),
    ).options(
        selectinload(ContentItem.content_files),
        selectinload(ContentItem.content_texts).selectinload(ContentText.source_file),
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
