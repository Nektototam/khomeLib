from __future__ import annotations

import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.models.user_content_artifact import UserContentArtifact
from app.schemas.personalization import PersonalFullTextSearchHitDto, PersonalFullTextSearchResponse
from app.services import content_items as content_items_service
from app.services import personal_content


@dataclass(slots=True)
class PersonalSearchHit:
    artifact: UserContentArtifact
    snippet: str
    match_count: int
    locator: dict[str, object]
    availability_status: str


def search_personal_library(
    db: Session,
    *,
    user: UserAccount,
    query: str,
    limit: int,
    offset: int,
) -> PersonalFullTextSearchResponse:
    normalized_query = query.strip()
    if not normalized_query:
        return PersonalFullTextSearchResponse(
            query=query,
            total=0,
            limit=limit,
            offset=offset,
            items=[],
        )

    artifacts = list(
        db.scalars(
            select(UserContentArtifact)
            .join(UserContentArtifact.content_item)
            .where(
                UserContentArtifact.user_id == user.id,
                ContentItem.is_deleted.is_(False),
            )
            .options(
                selectinload(UserContentArtifact.content_item).selectinload(ContentItem.content_files),
                selectinload(UserContentArtifact.source_file),
            )
            .order_by(UserContentArtifact.last_accessed_at.desc())
        )
    )

    hits: list[PersonalSearchHit] = []
    query_folded = normalized_query.casefold()
    for artifact in artifacts:
        if artifact.status == "error":
            continue

        source_file = artifact.source_file
        if source_file is None and artifact.content_item is not None:
            source_file = content_items_service.get_primary_file(artifact.content_item)

        availability_status = artifact.status
        if personal_content.is_personal_copy_stale(artifact, source_file):
            availability_status = "stale"

        best_hit: PersonalSearchHit | None = None
        for segment in personal_content.read_personal_copy_search_segments(artifact):
            if not isinstance(segment, dict):
                continue
            text = segment.get("text")
            if not isinstance(text, str) or not text.strip():
                continue
            match_count = text.casefold().count(query_folded)
            if match_count <= 0:
                continue
            locator = segment.get("locator") if isinstance(segment.get("locator"), dict) else {}
            candidate = PersonalSearchHit(
                artifact=artifact,
                snippet=build_snippet(text, normalized_query),
                match_count=match_count,
                locator=locator,
                availability_status=availability_status,
            )
            if best_hit is None or candidate.match_count > best_hit.match_count:
                best_hit = candidate

        if best_hit is not None:
            hits.append(best_hit)

    hits.sort(
        key=lambda hit: (
            hit.availability_status != "ready",
            -hit.match_count,
            (
                hit.artifact.content_item.title.casefold()
                if hit.artifact.content_item is not None
                else ""
            ),
        )
    )

    paged_hits = hits[offset : offset + limit]
    return PersonalFullTextSearchResponse(
        query=query,
        total=len(hits),
        limit=limit,
        offset=offset,
        items=[
            PersonalFullTextSearchHitDto(
                content_item_id=hit.artifact.content_item_id,
                content_item_title=(
                    hit.artifact.content_item.title
                    if hit.artifact.content_item is not None
                    else str(hit.artifact.content_item_id)
                ),
                snippet=hit.snippet,
                match_count=hit.match_count,
                locator=hit.locator,
                availability_status=hit.availability_status,
            )
            for hit in paged_hits
        ],
    )


def build_snippet(text: str, query: str, window: int = 160) -> str:
    normalized = re.sub(r"\s+", " ", text).strip()
    if not normalized:
        return ""

    lower_text = normalized.casefold()
    lower_query = query.casefold()
    index = lower_text.find(lower_query)
    if index < 0:
        return normalized[:window].rstrip() + ("…" if len(normalized) > window else "")

    start = max(0, index - window // 3)
    end = min(len(normalized), index + len(query) + window // 2)
    snippet = normalized[start:end].strip()
    if start > 0:
        snippet = f"…{snippet}"
    if end < len(normalized):
        snippet = f"{snippet}…"
    return snippet
