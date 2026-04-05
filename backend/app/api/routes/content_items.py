from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.common import PaginatedResponse
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    TextStatusDto,
)
from app.schemas.reader import ReaderDescriptorDto
from app.services import content_items as content_items_service
from app.services import reader as reader_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]


@router.get("", response_model=PaginatedResponse[ContentItemCardDto])
def get_content_items(
    q: str | None = None,
    author: str | None = Query(default=None, max_length=160),
    content_type: Literal["book", "document"] | None = None,
    language: str | None = Query(default=None, max_length=32),
    media_format: str | None = Query(default=None, max_length=32),
    has_text: bool | None = None,
    metadata_quality: Literal["raw", "normalized", "verified"] | None = None,
    limit: int = 20,
    offset: int = 0,
    db: DbSession = None,
) -> PaginatedResponse[ContentItemCardDto]:
    items, total = content_items_service.list_content_items(
        db,
        q=q,
        author=author,
        content_type=content_type,
        language=language,
        media_format=media_format,
        has_text=has_text,
        metadata_quality=metadata_quality,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse[ContentItemCardDto](
        items=[content_items_service.to_card_dto(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/{content_item_id}", response_model=ContentItemDetailDto)
def get_content_item_detail(
    content_item_id: UUID,
    db: DbSession = None,
) -> ContentItemDetailDto:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    return content_items_service.to_detail_dto(item)


@router.get("/{content_item_id}/files", response_model=list[ContentFileDto])
def get_content_item_files(content_item_id: UUID, db: DbSession = None) -> list[ContentFileDto]:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    return [content_items_service.to_file_dto(content_file) for content_file in item.content_files]


@router.get("/{content_item_id}/text-status", response_model=TextStatusDto)
def get_content_item_text_status(content_item_id: UUID, db: DbSession = None) -> TextStatusDto:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    return content_items_service.get_text_status(item)


@router.get("/{content_item_id}/read", response_model=ReaderDescriptorDto)
def get_reader_descriptor(
    content_item_id: UUID,
    chunk_offset: int = Query(default=0, ge=0),
    chunk_limit: int = Query(default=20, ge=1, le=100),
    current_user: CurrentUser = None,
    db: DbSession = None,
) -> ReaderDescriptorDto:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    return reader_service.build_reader_descriptor_paginated(
        item,
        chunk_offset=chunk_offset,
        chunk_limit=chunk_limit,
        db=db,
        user=current_user,
    )
