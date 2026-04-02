from __future__ import annotations

from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem


def get_content_file(db: Session, content_file_id: UUID) -> ContentFile | None:
    stmt = (
        select(ContentFile)
        .where(ContentFile.id == content_file_id)
        .options(joinedload(ContentFile.storage_root))
    )
    return db.scalar(stmt)


def resolve_download_path(content_file: ContentFile) -> Path | None:
    if not content_file.is_available:
        return None

    candidates: list[Path] = []
    if content_file.absolute_path_cache:
        candidates.append(Path(content_file.absolute_path_cache))

    if content_file.storage_root is not None:
        candidates.append(Path(content_file.storage_root.root_path) / content_file.relative_path)

    for candidate in candidates:
        if candidate.exists() and candidate.is_file():
            return candidate

    return None


def get_primary_file(content_item: ContentItem) -> ContentFile | None:
    for content_file in content_item.content_files:
        if content_file.is_primary:
            return content_file
    for content_file in content_item.content_files:
        if content_file.is_available:
            return content_file
    if content_item.content_files:
        return content_item.content_files[0]
    return None