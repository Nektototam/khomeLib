from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot
from app.schemas.storage_roots import (
    StorageRootCreate,
    StorageRootDto,
    StorageRootStatsDto,
    StorageRootUpdate,
)


class StorageRootConflictError(Exception):
    """Raised when a storage root conflicts with an existing unique constraint."""


def to_dto(model: StorageRoot) -> StorageRootDto:
    return StorageRootDto.model_validate(model, from_attributes=True)


def list_storage_roots(
    db: Session,
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[StorageRoot], int]:
    total = int(db.scalar(select(func.count(StorageRoot.id))) or 0)
    stmt = (
        select(StorageRoot)
        .order_by(StorageRoot.priority.asc(), StorageRoot.name.asc())
        .offset(offset)
        .limit(limit)
    )
    return list(db.scalars(stmt)), total


def get_storage_root(db: Session, storage_root_id: UUID) -> StorageRoot | None:
    stmt = select(StorageRoot).where(StorageRoot.id == storage_root_id)
    return db.scalar(stmt)


def create_storage_root(db: Session, payload: StorageRootCreate) -> StorageRoot:
    storage_root = StorageRoot(**payload.model_dump())
    db.add(storage_root)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise StorageRootConflictError() from exc
    db.refresh(storage_root)
    return storage_root


def update_storage_root(db: Session, model: StorageRoot, payload: StorageRootUpdate) -> StorageRoot:
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(model, field, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise StorageRootConflictError() from exc
    db.refresh(model)
    return model


def get_storage_root_stats(db: Session, storage_root_id: UUID) -> StorageRootStatsDto:
    books_count = int(
        db.scalar(
            select(func.count(ContentItem.id)).where(
                ContentItem.storage_root_id == storage_root_id,
                ContentItem.content_type == "book",
                ContentItem.is_deleted.is_(False),
            )
        )
        or 0
    )
    documents_count = int(
        db.scalar(
            select(func.count(ContentItem.id)).where(
                ContentItem.storage_root_id == storage_root_id,
                ContentItem.content_type == "document",
                ContentItem.is_deleted.is_(False),
            )
        )
        or 0
    )
    storage_root = get_storage_root(db, storage_root_id)
    files_count = int(
        db.scalar(
            select(func.count(ContentFile.id)).where(
                ContentFile.storage_root_id == storage_root_id,
            )
        )
        or 0
    )
    parse_errors_count = int(
        db.scalar(
            select(func.count(ContentFile.id)).where(
                ContentFile.storage_root_id == storage_root_id,
                ContentFile.extract_status == "error",
            )
        )
        or 0
    )
    return StorageRootStatsDto(
        storage_root_id=storage_root_id,
        files_count=files_count,
        books_count=books_count,
        documents_count=documents_count,
        parse_errors_count=parse_errors_count,
        last_scan_at=storage_root.last_scan_at if storage_root else None,
    )
