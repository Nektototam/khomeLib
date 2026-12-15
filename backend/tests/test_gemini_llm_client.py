"""Unit tests for the direct Gemini LLM client, two-tier routing, and judge schema."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from google.genai import types

from app.core.config import get_settings
from app.services.conversational.llm_client import (
    DEFAULT_TOOLS,
    BaseLlmAdapter,
    GeminiAdapter,
    LlmClient,
    OpenAICompatibleAdapter,
    TemplateAdapter,
    _convert_messages_to_gemini,
    _convert_openai_tools_to_gemini,
    iter_assistant_text_deltas,
    normalize_gemini_model_name,
)
from app.services.conversational.llm_judge import (
    ConversationalLlmJudge,
    _JudgeResponseSchema,
)


def test_normalize_gemini_model_name() -> None:
    assert normalize_gemini_model_name("gemini:gemini-3.5-flash-lite") == "gemini-3.5-flash-lite"
    assert normalize_gemini_model_name("models/gemini-3.5-flash-lite") == "gemini-3.5-flash-lite"
    assert normalize_gemini_model_name("  gemini-3.5-flash-lite  ") == "gemini-3.5-flash-lite"


def test_llm_client_from_settings_supports_gemini_openai_compatible_and_template(
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "gemini")
    monkeypatch.setenv("KHOMELIB_GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL", "gemini:gemini-3.5-flash-lite")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL_FAST", "gemini-3.5-flash-lite")
    monkeypatch.setenv("KHOMELIB_AI_CHAT_MODEL_STRONG", "gemini-3.8-flash")
    get_settings.cache_clear()
    try:
        client = LlmClient.from_settings()
        assert client.provider == "gemini"
        assert isinstance(client._adapter, GeminiAdapter)
        assert client.planning_model == "gemini-3.5-flash-lite"
        assert client.synthesis_model == "gemini-3.8-flash"
    finally:
        get_settings.cache_clear()

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "openai_compatible")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setenv("KHOMELIB_OPENAI_COMPATIBLE_API_KEY", "local")
    get_settings.cache_clear()
    try:
        client = LlmClient.from_settings()
        assert client.provider == "openai_compatible"
        assert isinstance(client._adapter, OpenAICompatibleAdapter)
    finally:
        get_settings.cache_clear()

    monkeypatch.setenv("KHOMELIB_AI_CHAT_PROVIDER", "template")
    get_settings.cache_clear()
    try:
        client = LlmClient.from_settings()
        assert client.provider == "template"
        assert isinstance(client._adapter, TemplateAdapter)
    finally:
        get_settings.cache_clear()


def test_convert_openai_tools_to_gemini_produces_four_declarations() -> None:
    converted = _convert_openai_tools_to_gemini(DEFAULT_TOOLS)
    assert len(converted) == 1
    declarations = converted[0].function_declarations
    assert declarations is not None
    assert [d.name for d in declarations] == [
        "search_personal_context",
        "search_library",
        "retrieve_chunks",
        "suggest_action",
    ]


def test_convert_messages_to_gemini_preserves_passthrough_and_maps_tool_names() -> None:
    passthrough_content = types.Content(
        role="model",
        parts=[
            types.Part.from_function_call(
                name="search_library",
                args={"query": "стоицизм"},
            )
        ],
    )
    messages = [
        {"role": "system", "content": "Sys 1"},
        {"role": "system", "content": "Sys 2"},
        {"role": "user", "content": "Найди книги о стоицизме"},
        {
            "role": "assistant",
            "content": None,
            "tool_calls": [
                {
                    "id": "call_1",
                    "type": "function",
                    "function": {"name": "search_library", "arguments": '{"query": "стоицизм"}'},
                }
            ],
            "_gemini_content": passthrough_content,
        },
        {
            "role": "tool",
            "tool_call_id": "call_1",
            "content": '{"items": ["Стоицизм"]}',
        },
    ]

    sys_instr, contents = _convert_messages_to_gemini(messages)
    assert sys_instr == "Sys 1\n\nSys 2"
    assert len(contents) == 3
    assert contents[0].role == "user"
    assert contents[1] is passthrough_content
    assert contents[2].role == "user"
    fn_resp = contents[2].parts[0].function_response
    assert fn_resp is not None
    assert fn_resp.name == "search_library"
    assert fn_resp.response == {"items": ["Стоицизм"]}


def test_gemini_adapter_tool_calls_and_thinking_config() -> None:
    calls: list[dict] = []

    async def _generate_content(*, model, contents, config):
        calls.append({"model": model, "contents": contents, "config": config})
        if config.tools:
            fc = SimpleNamespace(id="fc_1", name="search_library", args={"query": "virtue"})
            part_thought = SimpleNamespace(text="plan thought", thought=True, function_call=None)
            part_fc = SimpleNamespace(text=None, thought=False, function_call=fc)
            return SimpleNamespace(
                candidates=[
                    SimpleNamespace(
                        content=SimpleNamespace(parts=[part_thought, part_fc], role="model")
                    )
                ]
            )
        return SimpleNamespace(
            candidates=[
                SimpleNamespace(
                    content=types.Content(
                        role="model",
                        parts=[types.Part.from_text(text="Финальный ответ.")],
                    )
                )
            ]
        )

    adapter = GeminiAdapter(
        api_key="test-key",
        model="gemini:gemini-3.5-flash-lite",
        reasoning_effort="low",
    )
    adapter._client = SimpleNamespace(
        aio=SimpleNamespace(models=SimpleNamespace(generate_content=_generate_content))
    )

    async def _run():
        plan = await adapter.chat(
            messages=[{"role": "user", "content": "Найди добродетель"}],
            tools=DEFAULT_TOOLS,
            stream=False,
        )
        assert plan["message"]["content"] == ""
        assert len(plan["message"]["tool_calls"]) == 1
        assert plan["message"]["tool_calls"][0]["function"]["name"] == "search_library"
        assert "_gemini_content" in plan
        assert calls[0]["model"] == "gemini-3.5-flash-lite"
        assert calls[0]["config"].thinking_config.thinking_level == types.ThinkingLevel.MINIMAL
        assert calls[0]["config"].thinking_config.thinking_budget is None

        plan_non_lite = await adapter.chat(
            messages=[{"role": "user", "content": "Найди добродетель"}],
            tools=DEFAULT_TOOLS,
            stream=False,
            model="gemini-3.8-flash",
        )
        assert len(plan_non_lite["message"]["tool_calls"]) == 1
        assert calls[1]["model"] == "gemini-3.8-flash"
        assert calls[1]["config"].thinking_config.thinking_level == types.ThinkingLevel.LOW

        final = await adapter.chat(
            messages=[{"role": "user", "content": "Итог"}],
            tools=None,
            stream=False,
            model="gemini-3.8-flash",
        )
        assert final["message"]["content"] == "Финальный ответ."
        assert calls[2]["model"] == "gemini-3.8-flash"
        assert calls[2]["config"].thinking_config.thinking_level == types.ThinkingLevel.LOW

    asyncio.run(_run())


def test_gemini_adapter_streaming_excludes_thought_parts() -> None:
    async def _generate_content_stream(*, model, contents, config):
        async def _gen():
            yield SimpleNamespace(
                candidates=[
                    SimpleNamespace(
                        content=SimpleNamespace(
                            parts=[
                                SimpleNamespace(text="hidden reasoning", thought=True),
                                SimpleNamespace(text="Привет, ", thought=False),
                            ]
                        )
                    )
                ]
            )
            yield SimpleNamespace(
                candidates=[
                    SimpleNamespace(
                        content=SimpleNamespace(
                            parts=[SimpleNamespace(text="друг!", thought=False)]
                        )
                    )
                ]
            )

        return _gen()

    adapter = GeminiAdapter(api_key="test-key", model="gemini-3.5-flash-lite")
    adapter._client = SimpleNamespace(
        aio=SimpleNamespace(
            models=SimpleNamespace(generate_content_stream=_generate_content_stream)
        )
    )

    async def _collect():
        stream = await adapter.chat(
            messages=[{"role": "user", "content": "hi"}],
            stream=True,
        )
        return [d async for d in iter_assistant_text_deltas(stream)]

    assert asyncio.run(_collect()) == ["Привет, ", "друг!"]


def test_llm_client_two_tier_routing_fast_vs_strong() -> None:
    class RecordingAdapter(BaseLlmAdapter):
        def __init__(self) -> None:
            self.calls: list[dict] = []

        async def chat(
            self,
            messages,
            tools=None,
            stream=False,
            temperature=0.2,
            max_tokens=800,
            model=None,
        ):
            self.calls.append({"model": model, "tools": tools})
            return {"message": {"content": "Direct reply", "tool_calls": []}}

    adapter = RecordingAdapter()
    client = LlmClient(
        provider="template",
        model="gemini-3.5-flash-lite",
        planning_model="gemini-3.5-flash-lite",
        synthesis_model="gemini-3.8-flash",
    )
    client._adapter = adapter

    # Fast tier skips second call when no tools are invoked and planning == fast
    asyncio.run(
        client.chat(
            messages=[{"role": "user", "content": "hi"}],
            tools=DEFAULT_TOOLS,
            synthesis_tier="fast",
        )
    )
    assert [c["model"] for c in adapter.calls] == ["gemini-3.5-flash-lite"]

    adapter.calls.clear()
    # Strong tier invokes synthesis_model when planning != synthesis_model
    asyncio.run(
        client.chat(
            messages=[{"role": "user", "content": "deep comparison"}],
            tools=DEFAULT_TOOLS,
            synthesis_tier="strong",
        )
    )
    assert [c["model"] for c in adapter.calls] == [
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
    ]


def test_openai_compatible_adapter_strips_internal_underscore_keys() -> None:
    captured: dict = {}

    async def _create(**kwargs):
        captured["kwargs"] = kwargs
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="ok"))]
        )

    adapter = OpenAICompatibleAdapter(
        base_url="http://localhost:11434/v1",
        api_key="local",
        model="qwen3.5:4b",
    )
    adapter._client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=_create))
    )

    asyncio.run(
        adapter.chat(
            messages=[
                {
                    "role": "assistant",
                    "content": "hi",
                    "_gemini_content": object(),
                }
            ]
        )
    )
    sent_messages = captured["kwargs"]["messages"]
    assert "_gemini_content" not in sent_messages[0]
    assert sent_messages[0] == {"role": "assistant", "content": "hi"}


def test_conversational_llm_judge_passes_response_schema_for_llm_client() -> None:
    client = LlmClient(provider="gemini", model="gemini-3.5-flash-lite", api_key="test")
    client.chat = AsyncMock(
        return_value={
            "message": {
                "content": '{"score": 0.9, "passed": true, "explanation": "Grounded"}'
            }
        }
    )
    judge = ConversationalLlmJudge(llm_client=client)

    result = asyncio.run(
        judge.judge_citation(
            response="По книге «Стоицизм»...",
            sources=[{"title": "Стоицизм", "snippet": "Цитата"}],
        )
    )
    assert result.passed is True
    assert result.score == 0.9
    assert result.explanation == "Grounded"
    call_kwargs = client.chat.call_args.kwargs
    assert call_kwargs["response_schema"] is _JudgeResponseSchema
