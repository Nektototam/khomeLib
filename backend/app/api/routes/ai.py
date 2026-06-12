from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.ai import (
    AiChatResponse,
    ConversationalChatRequest,
    ConversationalChatResponse,
    LibraryChatRequest,
)
from app.services import ai as ai_service
from app.services.conversational.chat_service import ChatService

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


# --- Conversational Core (primary chat surface, spec 022) ---

# Note: For this skeleton slice we accept user_id in payload.
# Future: replace with authenticated dependency (get_current_active_user) and drop user_id from body.
@router.post("/chat", response_model=ConversationalChatResponse)
async def chat_conversational(payload: ConversationalChatRequest) -> ConversationalChatResponse:
    """Primary conversational companion endpoint.

    Calls the LlmClient-backed ChatService (tool loop, personal priority, graceful fallbacks).
    Retrieval and memory are still stubs (Phase 0/early Phase 1) — the LLM call and
    basic context injection already run through the real abstraction.
    """
    chat_svc = ChatService()  # later: dependency-injected with real retrieval + memory
    turn = await chat_svc.chat(
        user_id=payload.user_id,
        message=payload.message,
        conversation_history=payload.conversation_history,
    )
    return ConversationalChatResponse(
        user_message=turn.user_message,
        assistant_response=turn.assistant_response,
        sources=turn.sources or [],
        suggested_actions=turn.suggested_actions or [],
        retrieval_trace=turn.retrieval_trace,
    )
