"""Single-pass filtering and self-excluding facet aggregation for catalog items."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from app.models.content_item import ContentItem
from app.schemas.content_items import ContentItemsFacetsDto, FacetBucketDto
from app.services.catalog_metadata import (
    _author_query_matches_name,
    _extract_bibliographic_strings,
    _extract_contributors,
    _extract_series_metadata,
    _read_primary_file_raw_metadata,
    _series_query_matches_name,
    get_primary_file,
)

AUTHOR_FACET_SUGGESTION_LIMIT = 25
SERIES_FACET_SUGGESTION_LIMIT = 25


def empty_content_item_facets() -> ContentItemsFacetsDto:
    return ContentItemsFacetsDto(
        authors=[],
        series=[],
        genres=[],
        years=[],
        languages=[],
        formats=[],
    )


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


@dataclass(slots=True)
class _ExtractedCatalogItem:
    item: ContentItem
    author_names: list[str]
    all_contributor_names: list[str]
    series_name: str | None
    genres: list[str]
    publication_year: int | None
    language: str | None
    media_format: str | None


def _extract_item_signals(item: ContentItem) -> _ExtractedCatalogItem:
    raw_metadata = _read_primary_file_raw_metadata(item)
    contributors = _extract_contributors(raw_metadata)
    all_names = [contributor.display_name for contributor in contributors]
    author_names = [
        contributor.display_name for contributor in contributors if contributor.role == "author"
    ]
    visible_authors = author_names or all_names
    series_name, _ = _extract_series_metadata(raw_metadata)
    genres = _extract_bibliographic_strings(raw_metadata, "genres")
    primary_file = get_primary_file(item)
    media_format = primary_file.media_format if primary_file is not None else None
    return _ExtractedCatalogItem(
        item=item,
        author_names=visible_authors,
        all_contributor_names=all_names,
        series_name=series_name,
        genres=genres,
        publication_year=item.publication_year,
        language=item.language,
        media_format=media_format,
    )


def filter_and_build_facets(
    items: list[ContentItem],
    *,
    include_refinement_facets: bool,
    normalized_author: str,
    normalized_series: str,
    normalized_genre: str,
    publication_year: int | None,
    normalized_language: str,
    normalized_media_format: str,
) -> tuple[list[ContentItem], ContentItemsFacetsDto, list[str]]:
    """Filter items and compute self-excluding facet counts in a single extraction pass."""
    matching_items: list[ContentItem] = []
    matching_series_names: list[str] = []

    author_values: list[str] = []
    series_values: list[str] = []
    genre_values: list[str] = []
    year_values: list[str] = []
    language_values: list[str] = []
    format_values: list[str] = []

    for item in items:
        signals = _extract_item_signals(item)

        match_author = not normalized_author or any(
            _author_query_matches_name(normalized_author, name)
            for name in signals.all_contributor_names
        )
        match_series = not normalized_series or _series_query_matches_name(
            normalized_series, signals.series_name or ""
        )
        match_genre = not normalized_genre or any(
            normalized_genre in genre.casefold() for genre in signals.genres
        )
        match_year = (
            publication_year is None or signals.publication_year == publication_year
        )
        match_language = (
            not normalized_language
            or (signals.language or "").casefold() == normalized_language
        )
        match_format = not normalized_media_format or (
            signals.media_format is not None
            and signals.media_format.casefold() == normalized_media_format
        )

        if (
            match_author
            and match_series
            and match_genre
            and match_year
            and match_language
            and match_format
        ):
            matching_items.append(item)
            matching_series_names.append(signals.series_name or "")

        if not include_refinement_facets:
            continue

        if match_series and match_genre and match_year and match_language and match_format:
            author_values.extend(signals.author_names)
        if match_author and match_genre and match_year and match_language and match_format:
            if signals.series_name is not None:
                series_values.append(signals.series_name)
        if match_author and match_series and match_year and match_language and match_format:
            genre_values.extend(signals.genres)
        if match_author and match_series and match_genre and match_language and match_format:
            if signals.publication_year is not None:
                year_values.append(str(signals.publication_year))
        if match_author and match_series and match_genre and match_year and match_format:
            if signals.language is not None:
                language_values.append(signals.language)
        if match_author and match_series and match_genre and match_year and match_language:
            if signals.media_format is not None:
                format_values.append(signals.media_format)

    if not include_refinement_facets:
        return matching_items, empty_content_item_facets(), matching_series_names

    facets = ContentItemsFacetsDto(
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
    return matching_items, facets, matching_series_names
