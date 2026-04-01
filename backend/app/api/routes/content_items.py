from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.content_items import (
    ContentFileDto,
    ContentItemCardDto,
    ContentItemDetailDto,
    TextStatusDto,
)
from app.services import content_items as content_items_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]


@router.get("", response_model=PaginatedResponse[ContentItemCardDto])
def get_content_items(
    limit: int = 20,
    offset: int = 0,
    db: DbSession = None,
) -> PaginatedResponse[ContentItemCardDto]:
    items = [
        content_items_service.to_card_dto(item)
        for item in content_items_service.list_content_items(db)
    ]
    return PaginatedResponse[ContentItemCardDto](
        items=items[offset : offset + limit],
        total=len(items),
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


@router.get("/{content_item_id}/read")
def get_reader_descriptor(content_item_id: UUID, db: DbSession = None) -> dict[str, object]:
    item = content_items_service.get_content_item(db, content_item_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Content item not found.")
    source_file = content_items_service.get_primary_file(item)
    return {
        "contentItemId": str(content_item_id),
        "readerType": content_items_service.get_reader_type(item),
        "sourceFileId": str(source_file.id) if source_file else None,
        "chapters": [],
    }
