from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.ai import AiChatResponse, LibraryChatRequest
from app.services import ai as ai_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]


@router.post("/chat/library", response_model=AiChatResponse)
def chat_library(payload: LibraryChatRequest, db: DbSession = None) -> AiChatResponse:
    return ai_service.chat_over_library(db, payload)


@router.post("/chat/content-items/{content_item_id}", response_model=AiChatResponse)
def chat_content_item(
    content_item_id: UUID,
    payload: LibraryChatRequest,
    db: DbSession = None,
) -> AiChatResponse:
    try:
        return ai_service.chat_over_content_item(db, content_item_id, payload)
    except ai_service.AiContentItemNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item not found.",
        ) from exc
