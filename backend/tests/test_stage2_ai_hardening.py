from __future__ import annotations

import asyncio
import json
from contextlib import contextmanager
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.models.user_content_artifact import UserContentArtifact
from app.schemas.search import SemanticSearchRequest
from app.services import semantic as semantic_service
from app.services.conversational import chat_service as chat_service_mod
from app.services.conversational.chat_service import ChatService, _select_prompt_hits
from app.services.conversational.llm_client import (
    BaseLlmAdapter,
    LlmClient,
    _delta_from_chunk,
    iter_assistant_text_deltas,
)
from app.services.conversational.retrieval_service import (
    ConversationalRetrievalService,
    RetrievalContext,
    RetrievalHit,
)


def test_semantic_search_batches_candidate_embeddings(db_session: Session, monkeypatch) -> None:
    for idx in range(3):
        db_session.add(
            ContentItem(
                title=f"Philosophy Volume {idx}",
                content_type="book",
                summary=f"Stoic reflections on virtue number {idx}.",
                is_deleted=False,
            )
        )
    db_session.commit()

    calls: list[list[str]] = []
    real_build_embeddings = semantic_service.build_embeddings

    def spy_build_embeddings(texts):
        calls.append(list(texts))
        return real_build_embeddings(texts)

    monkeypatch.setattr(semantic_service, "build_embeddings", spy_build_embeddings)

    response = semantic_service.semantic_search(
        db_session,
        SemanticSearchRequest(
            query="stoic virtue",
            limit=5,
        ),
    )

    assert len(response.items) == 3
    # 1 call for query + 1 batched call for all candidates (not 1 per candidate)
    assert len(calls) == 2
    assert len(calls[1]) == 3


def test_llm_client_avoids_duplicate_call_for_same_model_and_strips_empty_tool_calls() -> None:
    class RecordingAdapter(BaseLlmAdapter):
        def __init__(self) -> None:
            self.calls: list[dict] = []

        async def chat(self, messages, tools=None, stream=False, temperature=0.2, max_tokens=800, model=None):
            self.calls.append({"messages": list(messages), "tools": tools, "model": model})
            return {"message": {"content": "Direct grounded reply.", "tool_calls": []}}

    same_adapter = RecordingAdapter()
    same_client = LlmClient(
        provider="template",
        model="qwen-local",
        planning_model="qwen-local",
        synthesis_model="qwen-local",
    )
    same_client._adapter = same_adapter

    resp = asyncio.run(
        same_client.chat(
            messages=[{"role": "user", "content": "hi"}],
            tools=[{"type": "function", "function": {"name": "search_library"}}],
        )
    )
    assert resp["message"]["content"] == "Direct grounded reply."
    assert len(same_adapter.calls) == 1

    split_adapter = RecordingAdapter()
    split_client = LlmClient(
        provider="template",
        model="fast",
        planning_model="fast",
        synthesis_model="strong",
    )
    split_client._adapter = split_adapter

    asyncio.run(
        split_client.chat(
            messages=[{"role": "user", "content": "hi"}],
            tools=[{"type": "function", "function": {"name": "search_library"}}],
        )
    )
    assert [c["model"] for c in split_adapter.calls] == ["fast", "strong"]
    assert all("tool_calls" not in m for m in split_adapter.calls[1]["messages"])


def test_stream_delta_helpers_ignore_empty_choices() -> None:
    empty_obj = SimpleNamespace(choices=[])
    assert _delta_from_chunk(empty_obj) == ""

    async def _collect():
        return [d async for d in iter_assistant_text_deltas(empty_obj)]

    assert asyncio.run(_collect()) == []


def test_retrieval_omits_storage_path_and_skips_deleted_items(
    db_session: Session, tmp_path
) -> None:
    user = UserAccount(username="reader", password_hash="x", is_active=True)
    deleted_item = ContentItem(title="Deleted Book", content_type="book", is_deleted=True)
    kept_item = ContentItem(title="Kept Book", content_type="book", is_deleted=False, summary="A")
    db_session.add_all([user, deleted_item, kept_item])
    db_session.flush()

    personal_file = tmp_path / "secret-path.txt"
    personal_file.write_text("Personal reflection notes", encoding="utf-8")
    db_session.add(
        UserContentArtifact(
            user_id=user.id,
            content_item_id=kept_item.id,
            status="ready",
            storage_path=str(personal_file),
            char_count=25,
            search_segment_count=1,
        )
    )
    db_session.commit()

    ret = ConversationalRetrievalService(db_session, get_settings())
    assert ret._on_demand_extract_segments(user.id, deleted_item.id) == []

    ctx = asyncio.run(ret.retrieve_context(user_id=user.id, query="reflection", max_books=5))
    personal_hits = [h for h in ctx.hits if h.source == "personal"]
    assert personal_hits
    assert "storage_path" not in personal_hits[0].locator


def test_select_prompt_hits_prioritizes_fine_hits() -> None:
    coarse = [
        RetrievalHit(
            content_item_id=uuid4(),
            title=f"Coarse {i}",
            snippet="...",
            locator={"type": "coarse"},
            score=0.9,
            source="coarse",
        )
        for i in range(11)
    ]
    fine = RetrievalHit(
        content_item_id=uuid4(),
        title="Fine Book",
        snippet="Exact passage",
        locator={"segmentIndex": 4},
        score=0.8,
        source="fine",
    )
    selected = _select_prompt_hits([*coarse, fine], max_hits=10)
    assert len(selected) == 10
    assert selected[0] is fine


def test_chat_service_awaits_retrieve_chunks_and_isolates_actions(monkeypatch) -> None:
    monkeypatch.setenv("KHOMELIB_AI_CHAT_TEMPERATURE", "0.45")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS", "512")
    get_settings.cache_clear()

    book_id = uuid4()
    seen_chat_kwargs: list[dict] = []

    class FakeLlm:
        provider = "template"
        model = "fake"

        async def chat(self, *, messages, tools, stream, temperature, max_tokens, tool_executor):
            seen_chat_kwargs.append({"temperature": temperature, "max_tokens": max_tokens})
            await tool_executor(
                {
                    "id": "call_1",
                    "function": {
                        "name": "retrieve_chunks",
                        "arguments": json.dumps(
                            {"book_ids": [str(book_id)], "query": "virtue", "depth": "light"}
                        ),
                    },
                }
            )
            await tool_executor(
                {
                    "id": "call_2",
                    "function": {
                        "name": "suggest_action",
                        "arguments": json.dumps(
                            {"action_type": "open_book", "content_item_id": str(book_id)}
                        ),
                    },
                }
            )
            return {"message": {"content": "Answer grounded in chunks."}}

    class FakeRetrieval:
        db = None

        async def retrieve_context(self, **kwargs):
            return RetrievalContext(hits=[], personal_context_summary="", trace={})

        async def retrieve_fine_chunks_for_books_async(
            self, user_id, book_ids, query, max_chunks, conversation_id=None
        ):
            return [
                RetrievalHit(
                    content_item_id=book_id,
                    title="Ethics",
                    snippet="Virtue is a habit.",
                    locator={"segmentIndex": 2},
                    score=0.95,
                    source="fine",
                )
            ]

    monkeypatch.setattr(chat_service_mod, "get_llm_client", lambda: FakeLlm())
    svc = ChatService(retrieval_service=FakeRetrieval(), memory_service=None)

    turn1 = asyncio.run(svc.chat(user_id=uuid4(), message="What is virtue?"))
    assert seen_chat_kwargs[0] == {"temperature": 0.45, "max_tokens": 512}
    assert len(turn1.suggested_actions or []) == 1
    assert any(src["title"] == "Ethics" for src in (turn1.sources or []))
    assert not hasattr(svc, "_suggested_actions")


def test_chat_stream_decouples_db_session_and_sanitizes_errors(
    auth_client: TestClient, db_session: Session, monkeypatch
) -> None:
    session_events: list[str] = []

    @contextmanager
    def spy_short_lived_db(_app):
        session_events.append("open")
        try:
            yield db_session
        finally:
            session_events.append("close")

    class FailingStreamChatService:
        def __init__(self, *args, **kwargs) -> None:
            pass

        async def aclose(self) -> None:
            return None

        async def chat(self, *args, **kwargs):
            # All DB phases opening before llm.chat must already be closed.
            raise RuntimeError("psycopg2://secret:pass@db:5432/internal failure")

    from app.api.routes import ai as ai_route

    monkeypatch.setattr(ai_route, "open_short_lived_db", spy_short_lived_db)
    monkeypatch.setattr(ai_route, "ChatService", FailingStreamChatService)

    resp = auth_client.post(
        "/api/v1/ai/chat/stream",
        json={"message": "hello"},
    )
    assert resp.status_code == 200
    assert "psycopg2://" not in resp.text
    assert "Ошибка при обращении к Аристотелю." in resp.text
    assert session_events == ["open", "close"]
