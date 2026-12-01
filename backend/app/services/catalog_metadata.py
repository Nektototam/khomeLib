"""Metadata extraction, matching helpers, and DTO mappers for catalog content items."""

from __future__ import annotations

import re
import uuid
from typing import Any
from uuid import UUID

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    ContributorDto,
    PrimaryFileDto,
)
from app.services import content_files as content_files_service

_PERSON_NAME_TOKEN_RE = re.compile(r"\w+", flags=re.UNICODE)
_SERIES_ANNOTATION_RE = re.compile(r"\[[^\]]*\]|\([^)]*\)")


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
    primary_file = get_primary_file(model)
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
        file_size_bytes=(primary_file.file_size_bytes if primary_file is not None else None),
        page_count=_extract_page_count(raw_metadata),
        raw_publication_date=_extract_raw_publication_date(raw_metadata),
        raw_metadata_excerpt=_extract_raw_metadata_excerpt(raw_metadata),
        search_scope="catalog-metadata",
        book_details=None,
        document_details=None,
        files=[to_file_dto(content_file) for content_file in model.content_files],
    )
