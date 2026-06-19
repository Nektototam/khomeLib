"""Tests for richer agentic tool execution: parallel calls, retry, thematic links."""

from __future__ import annotations

import asyncio
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from app.services.conversational.llm_client import LlmClient
from app.services.conversational.retrieval_service import ConversationalRetrievalService

# --- Parallel tool execution ---


def test_parallel_tool_execution() -> None:
    """Multiple tool_calls are executed concurrently."""

    executed: list[str] = []

    async def executor(tc: Any) -> str:
        name = tc.function.name
        await asyncio.sleep(0.05)  # simulate async I/O
        executed.append(name)
        return f"result-{name}"

    async def _run() -> None:
        client = LlmClient(provider="template", model="template")
        client._adapter = AsyncMock()

        # Planning turn returns two tool calls.
        tool_call_a = MagicMock()
        tool_call_a.id = "call_a"
        tool_call_a.function.name = "search_personal_context"
        tool_call_a.function.arguments = '{"query": "x"}'
        tool_call_b = MagicMock()
        tool_call_b.id = "call_b"
        tool_call_b.function.name = "search_library"
        tool_call_b.function.arguments = '{"query": "y"}'

        plan_msg = MagicMock()
        plan_msg.content = "plan"
        plan_msg.tool_calls = [tool_call_a, tool_call_b]
        plan_resp = MagicMock()
        plan_resp.choices = [MagicMock(message=plan_msg)]
        final_resp = MagicMock()
        final_resp.choices = [MagicMock(message=MagicMock(content="final"))]

        client._adapter.chat = AsyncMock(side_effect=[plan_resp, final_resp])

        result = await client.chat([{"role": "user", "content": "hi"}], tools=[{"type": "function"}], tool_executor=executor)
        assert result is final_resp
        assert set(executed) == {"search_personal_context", "search_library"}
        assert client._adapter.chat.call_count == 2

    asyncio.run(_run())


def test_tool_retry_on_transient_failure() -> None:
    """A failing tool is retried once before returning an error."""

    attempts = 0

    async def executor(tc: Any) -> str:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise RuntimeError("transient")
        return "ok"

    async def _run() -> None:
        client = LlmClient(provider="template", model="template")
        client._adapter = AsyncMock()

        tool_call = MagicMock()
        tool_call.id = "call_1"
        tool_call.function.name = "search_library"
        tool_call.function.arguments = '{"query": "x"}'

        plan_msg = MagicMock()
        plan_msg.content = "plan"
        plan_msg.tool_calls = [tool_call]
        plan_resp = MagicMock()
        plan_resp.choices = [MagicMock(message=plan_msg)]
        final_resp = MagicMock()
        final_resp.choices = [MagicMock(message=MagicMock(content="final"))]

        client._adapter.chat = AsyncMock(side_effect=[plan_resp, final_resp])

        await client.chat([{"role": "user", "content": "hi"}], tools=[{"type": "function"}], tool_executor=executor)
        assert attempts == 2

    asyncio.run(_run())


# --- Thematic links ---


def test_retrieve_thematic_links_excludes_seed_books(db_session: Any) -> None:
    """Thematic search returns related books but not the seeds themselves."""

    settings = type("Settings", (), {"conversation_cache_ttl_minutes": 45})()
    svc = ConversationalRetrievalService(db=db_session, settings=settings)

    seed_id = uuid4()
    seed = MagicMock()
    seed.id = seed_id
    seed.title = "Seed Book"
    seed.summary = "philosophy ethics"
    seed.annotation = None
    seed.description = None

    related_id = uuid4()
    related = MagicMock()
    related.id = related_id
    related.title = "Related Book"
    related.summary = "moral philosophy"
    related.annotation = None
    related.description = None

    with patch("app.services.conversational.retrieval_service.semantic_service") as mock_sem:
        result_item = MagicMock()
        result_item.content_item_id = related_id
        result_item.title = "Related Book"
        result_item.snippet = "moral philosophy"
        result_item.reason = ""
        result_item.semantic_score = 0.85
        mock_sem.semantic_search.return_value = MagicMock(items=[result_item])

        with patch.object(
            svc.db,
            "scalars",
            return_value=MagicMock(all=MagicMock(return_value=[seed])),
        ):
            hits = asyncio.run(
                svc.retrieve_thematic_links(
                    user_id=uuid4(),
                    seed_book_ids=[seed_id],
                    limit=5,
                )
            )

    assert len(hits) == 1
    assert hits[0].content_item_id == related_id
    assert hits[0].source == "thematic"


# --- Mood recommendations ---


def test_search_library_tool_schema_includes_mood() -> None:
    """SEARCH_LIBRARY_TOOL schema supports mood parameter."""

    from app.services.conversational.llm_client import SEARCH_LIBRARY_TOOL

    props = SEARCH_LIBRARY_TOOL["function"]["parameters"]["properties"]
    assert "mood" in props
    assert "thematic" in props
    assert "seed_book_ids" in props
