import asyncio
import contextlib
import json
import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.auth import (
    get_current_user,
    get_current_user_detached,
    open_short_lived_db,
)
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_ai, rate_limit_ai_detached
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.ai import (
    AiChatResponse,
    ConversationalChatRequest,
    ConversationalChatResponse,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationSummaryDto,
    ConversationTurnDto,
    LibraryChatRequest,
)
from app.services import ai as ai_service
from app.services.conversational import conversation_store
from app.services.conversational.chat_service import ChatService
from app.services.conversational.conversation_store import ConversationRewindError
from app.services.conversational.memory_service import MemoryService
from app.services.conversational.retrieval_service import ConversationalRetrievalService

router = APIRouter()
logger = logging.getLogger(__name__)
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]
CurrentUserDetached = Annotated[UserAccount, Depends(get_current_user_detached)]


# Compatibility helpers for Lyceum / catalog AI panel. Primary product chat is
# POST /chat and POST /chat/stream (ChatService).
@router.post(
    "/chat/library",
    response_model=AiChatResponse,
    dependencies=[Depends(rate_limit_ai)],
)
def chat_library(
    payload: LibraryChatRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> AiChatResponse:
    try:
        return ai_service.chat_over_library(db, payload)
    except ai_service.AiChatProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=ai_service.format_provider_error_for_user(exc),
        ) from exc


@router.post(
    "/chat/content-items/{content_item_id}",
    response_model=AiChatResponse,
    dependencies=[Depends(rate_limit_ai)],
)
def chat_content_item(
    content_item_id: UUID,
    payload: LibraryChatRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> AiChatResponse:
    try:
        return ai_service.chat_over_content_item(
            db,
            content_item_id,
            payload,
            user_id=current_user.id,
        )
    except ai_service.AiContentItemNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Content item not found.",
        ) from exc
    except ai_service.AiChatProviderError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=ai_service.format_provider_error_for_user(exc),
        ) from exc


# --- Conversational Core (primary chat surface, spec 022) ---

def _prepare_replace(
    payload: ConversationalChatRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> None:
    """Reject replace without a matching last turn before generation starts."""
    if payload.replace == "none":
        return
    if payload.conversation_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="replace requires conversation_id",
        )
    roles = ("assistant",) if payload.replace == "assistant" else ("assistant", "user")
    try:
        conversation_store.rewind_last_turns(
            db,
            payload.conversation_id,
            current_user.id,
            roles,
            commit=False,
        )
    except ConversationRewindError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc) or "last turns cannot be replaced",
        ) from exc


# Identity comes ONLY from the authenticated session (A.1). user_id is never
# accepted from the request body. db is required (no stub path).
@router.post(
    "/chat",
    response_model=ConversationalChatResponse,
    dependencies=[Depends(rate_limit_ai)],
)
async def chat_conversational(
    payload: ConversationalChatRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> ConversationalChatResponse:
    """Primary conversational companion endpoint.

    Calls the LlmClient-backed ChatService with real Memory + Retrieval.
    User identity is taken from the authenticated session, never from the body.
    """
    _prepare_replace(payload, current_user, db)
    mem = MemoryService(db)
    ret = ConversationalRetrievalService(db, get_settings())
    chat_svc = ChatService(retrieval_service=ret, memory_service=mem)

    try:
        try:
            turn = await chat_svc.chat(
                user_id=current_user.id,
                message=payload.message,
                conversation_id=payload.conversation_id,
                replace=payload.replace,
            )
        except ConversationRewindError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc) or "last turns cannot be replaced",
            ) from exc
        return ConversationalChatResponse(
            conversation_id=turn.conversation_id,
            user_message=turn.user_message,
            assistant_response=turn.assistant_response,
            sources=turn.sources or [],
            suggested_actions=turn.suggested_actions or [],
            retrieval_trace=turn.retrieval_trace,
        )
    finally:
        await chat_svc.aclose()


def _sse_frame(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post(
    "/chat/stream",
    dependencies=[Depends(rate_limit_ai_detached)],
)
async def chat_conversational_stream(
    request: Request,
    payload: ConversationalChatRequest,
    current_user: CurrentUserDetached,
) -> StreamingResponse:
    """SSE variant of the primary chat endpoint.

    Tool planning stays non-streaming; only the final answer is tokenized so
    the companion UI can render incrementally and abort via disconnect.
    The JSON `/chat` contract remains for tests, eval, and non-UI clients.
    """
    app = request.app
    offload_sync = getattr(app, "dependency_overrides", {}).get(get_db) is None
    with open_short_lived_db(app) as preflight_db:
        _prepare_replace(payload, current_user, preflight_db)

    chat_svc = ChatService(
        session_factory=lambda: open_short_lived_db(app),
        offload_sync=offload_sync,
    )

    async def event_publisher():
        queue: asyncio.Queue[dict | None] = asyncio.Queue(maxsize=256)

        async def token_sink(delta: str) -> None:
            await queue.put({"event": "token", "data": {"text": delta}})

        async def run() -> None:
            try:
                turn = await chat_svc.chat(
                    user_id=current_user.id,
                    message=payload.message,
                    conversation_id=payload.conversation_id,
                    token_sink=token_sink,
                    replace=payload.replace,
                )
                done = ConversationalChatResponse(
                    conversation_id=turn.conversation_id,
                    user_message=turn.user_message,
                    assistant_response=turn.assistant_response,
                    sources=turn.sources or [],
                    suggested_actions=turn.suggested_actions or [],
                    retrieval_trace=turn.retrieval_trace,
                )
                await queue.put(
                    {
                        "event": "done",
                        "data": done.model_dump(mode="json"),
                    }
                )
            except Exception:
                logger.exception("SSE chat stream failed user_id=%s", str(current_user.id))
                await queue.put(
                    {
                        "event": "error",
                        "data": {"message": "Ошибка при обращении к Аристотелю."},
                    }
                )
            finally:
                await chat_svc.aclose()
                await queue.put(None)

        task = asyncio.create_task(run())
        try:
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=15.0)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    break
                yield _sse_frame(item["event"], item["data"])
        finally:
            if not task.done():
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task

    return StreamingResponse(
        event_publisher(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# --- Conversation history read API (server-authoritative, A.3 / D.4) ---
# All routes are user-scoped via the session (A.1); a thread that is not owned
# by the caller is treated as not found (no cross-user leakage).

@router.get("/conversations", response_model=ConversationListResponse)
def list_conversations(
    current_user: CurrentUser,
    db: DbSession,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> ConversationListResponse:
    """List the authenticated user's conversation threads (most recent first)."""
    pairs = conversation_store.list_conversations(
        db, current_user.id, limit=limit, offset=offset
    )
    total = conversation_store.count_conversations(db, current_user.id)
    items = [
        ConversationSummaryDto(
            id=conversation.id,
            title=conversation.title,
            content_item_id=conversation.content_item_id,
            turn_count=turn_count,
            created_at=conversation.created_at,
            updated_at=conversation.updated_at,
            last_activity_at=conversation.last_activity_at,
        )
        for conversation, turn_count in pairs
    ]
    return ConversationListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation(
    conversation_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> ConversationDetailResponse:
    """Load a single thread with its (bounded) turns to restore the chat."""
    conversation = conversation_store.load_conversation(
        db, current_user.id, conversation_id
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    turns = conversation_store.load_turns(
        db, conversation_id, current_user.id, limit=limit, offset=offset
    )
    total_turns = conversation_store.count_turns(db, conversation_id, current_user.id)
    return ConversationDetailResponse(
        id=conversation.id,
        title=conversation.title,
        content_item_id=conversation.content_item_id,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        last_activity_at=conversation.last_activity_at,
        turns=[
            ConversationTurnDto(
                id=turn.id,
                role=turn.role,
                content=turn.content,
                sources=turn.sources,
                created_at=turn.created_at,
            )
            for turn in turns
        ],
        total_turns=total_turns,
        limit=limit,
        offset=offset,
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> None:
    """Delete one of the user's threads (cascades turns + embeddings)."""
    deleted = conversation_store.delete_conversation(
        db, current_user.id, conversation_id
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
