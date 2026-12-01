from typing import Annotated, NoReturn
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import verify_admin_credentials
from app.db import get_db
from app.schemas.common import (
    PaginatedResponse,
    PaginationParams,
    build_error_detail,
    build_pagination_dependency,
)
from app.schemas.storage_roots import (
    StorageRootCreate,
    StorageRootDto,
    StorageRootStatsDto,
    StorageRootUpdate,
)
from app.services import storage_roots as storage_roots_service

router = APIRouter(dependencies=[Depends(verify_admin_credentials)])
DbSession = Annotated[Session, Depends(get_db)]
StorageRootsPagination = Annotated[
    PaginationParams,
    Depends(build_pagination_dependency(default_limit=50)),
]


def _raise_api_error(
    *,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> NoReturn:
    raise HTTPException(
        status_code=status_code,
        detail=build_error_detail(code, message, details=details),
    )


@router.get("", response_model=PaginatedResponse[StorageRootDto])
def get_storage_roots(
    db: DbSession,
    pagination: StorageRootsPagination,
) -> PaginatedResponse[StorageRootDto]:
    items, total = storage_roots_service.list_storage_roots(
        db,
        limit=pagination.limit,
        offset=pagination.offset,
    )
    dto_items = [
        storage_roots_service.to_dto(item)
        for item in items
    ]
    return PaginatedResponse[StorageRootDto](
        items=dto_items,
        total=total,
        limit=pagination.limit,
        offset=pagination.offset,
    )


@router.post("", response_model=StorageRootDto, status_code=status.HTTP_201_CREATED)
def create_storage_root(
    payload: StorageRootCreate,
    db: DbSession,
) -> StorageRootDto:
    try:
        storage_root = storage_roots_service.create_storage_root(db, payload)
    except storage_roots_service.StorageRootConflictError:
        _raise_api_error(
            status_code=status.HTTP_409_CONFLICT,
            code="storage_root_conflict",
            message="Storage root with this path already exists.",
            details={"root_path": payload.root_path},
        )
    return storage_roots_service.to_dto(storage_root)


@router.get("/{storage_root_id}", response_model=StorageRootDto)
def get_storage_root(storage_root_id: UUID, db: DbSession) -> StorageRootDto:
    storage_root = storage_roots_service.get_storage_root(db, storage_root_id)
    if storage_root is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="storage_root_not_found",
            message="Storage root not found.",
            details={"storage_root_id": str(storage_root_id)},
        )
    return storage_roots_service.to_dto(storage_root)


@router.patch("/{storage_root_id}", response_model=StorageRootDto)
def update_storage_root(
    storage_root_id: UUID,
    payload: StorageRootUpdate,
    db: DbSession,
) -> StorageRootDto:
    existing = storage_roots_service.get_storage_root(db, storage_root_id)
    if existing is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="storage_root_not_found",
            message="Storage root not found.",
            details={"storage_root_id": str(storage_root_id)},
        )
    try:
        updated = storage_roots_service.update_storage_root(db, existing, payload)
    except storage_roots_service.StorageRootConflictError:
        _raise_api_error(
            status_code=status.HTTP_409_CONFLICT,
            code="storage_root_conflict",
            message="Storage root with this path already exists.",
            details={"storage_root_id": str(storage_root_id)},
        )
    return storage_roots_service.to_dto(updated)


@router.get("/{storage_root_id}/stats", response_model=StorageRootStatsDto)
def storage_root_stats(
    storage_root_id: UUID,
    db: DbSession,
) -> StorageRootStatsDto:
    storage_root = storage_roots_service.get_storage_root(db, storage_root_id)
    if storage_root is None:
        _raise_api_error(
            status_code=status.HTTP_404_NOT_FOUND,
            code="storage_root_not_found",
            message="Storage root not found.",
            details={"storage_root_id": str(storage_root_id)},
        )
    return storage_roots_service.get_storage_root_stats(db, storage_root_id)
