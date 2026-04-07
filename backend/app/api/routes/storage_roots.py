from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.storage_roots import (
    StorageRootCreate,
    StorageRootDto,
    StorageRootStatsDto,
    StorageRootUpdate,
)
from app.services import storage_roots as storage_roots_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]


@router.get("", response_model=PaginatedResponse[StorageRootDto])
def get_storage_roots(
    limit: int = 50,
    offset: int = 0,
    db: DbSession = None,
) -> PaginatedResponse[StorageRootDto]:
    items, total = storage_roots_service.list_storage_roots(
        db,
        limit=limit,
        offset=offset,
    )
    dto_items = [
        storage_roots_service.to_dto(item)
        for item in items
    ]
    return PaginatedResponse[StorageRootDto](
        items=dto_items,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=StorageRootDto, status_code=status.HTTP_201_CREATED)
def create_storage_root(
    payload: StorageRootCreate,
    db: DbSession = None,
) -> StorageRootDto:
    try:
        storage_root = storage_roots_service.create_storage_root(db, payload)
    except storage_roots_service.StorageRootConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Storage root with this path already exists.",
        ) from exc
    return storage_roots_service.to_dto(storage_root)


@router.get("/{storage_root_id}", response_model=StorageRootDto)
def get_storage_root(storage_root_id: UUID, db: DbSession = None) -> StorageRootDto:
    storage_root = storage_roots_service.get_storage_root(db, storage_root_id)
    if storage_root is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Storage root not found.")
    return storage_roots_service.to_dto(storage_root)


@router.patch("/{storage_root_id}", response_model=StorageRootDto)
def update_storage_root(
    storage_root_id: UUID,
    payload: StorageRootUpdate,
    db: DbSession = None,
) -> StorageRootDto:
    existing = storage_roots_service.get_storage_root(db, storage_root_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Storage root not found.")
    try:
        updated = storage_roots_service.update_storage_root(db, existing, payload)
    except storage_roots_service.StorageRootConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Storage root with this path already exists.",
        ) from exc
    return storage_roots_service.to_dto(updated)


@router.get("/{storage_root_id}/stats", response_model=StorageRootStatsDto)
def storage_root_stats(
    storage_root_id: UUID,
    db: DbSession = None,
) -> StorageRootStatsDto:
    storage_root = storage_roots_service.get_storage_root(db, storage_root_id)
    if storage_root is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Storage root not found.")
    return storage_roots_service.get_storage_root_stats(db, storage_root_id)
