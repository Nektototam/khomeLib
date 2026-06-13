from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.config import get_settings
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.ai import (
    AiChatResponse,
    ConversationalChatRequest,
    ConversationalChatResponse,
    LibraryChatRequest,
)
from app.services import ai as ai_service
from app.services.conversational.chat_service import ChatService
from app.services.conversational.memory_service import MemoryService
from app.services.conversational.retrieval_service import ConversationalRetrievalService

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]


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


# --- Conversational Core (primary chat surface, spec 022) ---

# Identity comes ONLY from the authenticated session (A.1). user_id is never
# accepted from the request body. db is required (no stub path).
@router.post("/chat", response_model=ConversationalChatResponse)
async def chat_conversational(
    payload: ConversationalChatRequest,
    current_user: CurrentUser,
    db: DbSession = None,
) -> ConversationalChatResponse:
    """Primary conversational companion endpoint.

    Calls the LlmClient-backed ChatService with real Memory + Retrieval.
    User identity is taken from the authenticated session, never from the body.
    """
    mem = MemoryService(db)
    ret = ConversationalRetrievalService(db, get_settings())
    chat_svc = ChatService(retrieval_service=ret, memory_service=mem)

    turn = await chat_svc.chat(
        user_id=current_user.id,
        message=payload.message,
        conversation_id=payload.conversation_id,
        conversation_history=payload.conversation_history,
    )
    return ConversationalChatResponse(
        conversation_id=turn.conversation_id,
        user_message=turn.user_message,
        assistant_response=turn.assistant_response,
        sources=turn.sources or [],
        suggested_actions=turn.suggested_actions or [],
        retrieval_trace=turn.retrieval_trace,
    )
