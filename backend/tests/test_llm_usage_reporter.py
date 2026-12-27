from __future__ import annotations

import asyncio
from types import SimpleNamespace

import httpx

from app.services import ai, llm_usage_reporter
from app.services.conversational import llm_client
from app.services.conversational.llm_client import GeminiAdapter
from app.services.llm_usage_reporter import (
    LLMUsageEvent,
    calculate_cost_usd,
    report_llm_usage,
    report_llm_usage_sync,
)


def _dummy_settings(**overrides):
    defaults = {
        "pasparto_base_url": "",
        "pasparto_api_key": "",
        "gemini_api_key": "dummy-key",
        "gemini_base_url": "",
        "ai_chat_model": "gemini-3.5-flash-lite",
        "ai_chat_temperature": 0.2,
        "ai_chat_max_output_tokens": 256,
        "ai_chat_reasoning_effort": "low",
        "ai_chat_reasoning_max_tokens": 0,
        "ai_chat_timeout_seconds": 30,
        "openai_compatible_base_url": "",
        "openai_compatible_api_key": "",
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


def test_calculate_cost_usd_matches_flash_lite():
    cost = calculate_cost_usd(1_000_000, 1_000_000, "gemini-3.5-flash-lite")
    assert abs(cost - 0.50) < 1e-6


def test_report_llm_usage_skips_when_unconfigured(monkeypatch):
    monkeypatch.setattr(llm_usage_reporter, "get_settings", lambda: _dummy_settings())
    event = LLMUsageEvent(
        provider="gemini",
        model="gemini-3.5-flash-lite",
        feature="chat",
        input_tokens=100,
        output_tokens=50,
        cost_usd=0.00003,
        latency_ms=100,
    )
    assert asyncio.run(report_llm_usage(event)) is False
    assert report_llm_usage_sync(event) is False


def test_report_llm_usage_async_and_sync_send_contract_payload(monkeypatch):
    captured: list[dict] = []

    class DummyAsyncClient:
        def __init__(self, timeout: float):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url: str, headers: dict, json: dict):
            captured.append({"url": url, "headers": headers, "json": json})
            return SimpleNamespace(status_code=200)

    class DummySyncClient:
        def __init__(self, timeout: float):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url: str, headers: dict, json: dict):
            captured.append({"url": url, "headers": headers, "json": json})
            return SimpleNamespace(status_code=200)

    monkeypatch.setattr(
        llm_usage_reporter,
        "get_settings",
        lambda: _dummy_settings(
            pasparto_base_url="https://pasparto.example/",
            pasparto_api_key="secret-k",
        ),
    )
    monkeypatch.setattr(httpx, "AsyncClient", DummyAsyncClient)
    monkeypatch.setattr(httpx, "Client", DummySyncClient)

    event = LLMUsageEvent(
        provider="gemini",
        model="gemini-3.5-flash-lite",
        feature="chat",
        input_tokens=200,
        output_tokens=100,
        cost_usd=0.00006,
        latency_ms=250,
    )
    assert asyncio.run(report_llm_usage(event)) is True
    assert report_llm_usage_sync(event) is True
    assert len(captured) == 2
    for req in captured:
        assert req["url"] == "https://pasparto.example/api/v1/ai-usage/ingest"
        assert req["headers"] == {"X-API-Key": "secret-k"}
        assert req["json"]["app_name"] == "aristotle"
        assert req["json"]["status"] == "ok"


def test_gemini_adapter_reports_non_stream_and_stream(monkeypatch):
    reported: list[LLMUsageEvent] = []

    async def fake_report(event: LLMUsageEvent) -> bool:
        reported.append(event)
        return True

    monkeypatch.setattr(llm_client, "report_llm_usage", fake_report)

    class FakeModels:
        async def generate_content(self, model, contents, config):
            return SimpleNamespace(
                candidates=[],
                text="hello",
                usage_metadata=SimpleNamespace(prompt_token_count=300, candidates_token_count=100),
            )

        async def generate_content_stream(self, model, contents, config):
            async def _gen():
                yield SimpleNamespace(candidates=[], text="hi ", usage_metadata=None)
                yield SimpleNamespace(
                    candidates=[],
                    text="there",
                    usage_metadata=SimpleNamespace(
                        prompt_token_count=400, candidates_token_count=150
                    ),
                )

            return _gen()

    adapter = GeminiAdapter(api_key="dummy", model="gemini-3.5-flash-lite")
    adapter._client = SimpleNamespace(aio=SimpleNamespace(models=FakeModels()))

    async def _run():
        resp = await adapter.chat(messages=[{"role": "user", "content": "ping"}], stream=False)
        assert resp["message"]["content"] == "hello"

        stream = await adapter.chat(messages=[{"role": "user", "content": "ping"}], stream=True)
        chunks = [c["message"]["content"] async for c in stream]
        assert "".join(chunks) == "hi there"

    asyncio.run(_run())
    assert len(reported) == 2
    assert reported[0].app_name == "aristotle"
    assert reported[0].input_tokens == 300
    assert reported[0].output_tokens == 100
    assert reported[1].input_tokens == 400
    assert reported[1].output_tokens == 150
    assert reported[1].status == "ok"


def test_legacy_chat_with_gemini_reports_usage(monkeypatch):
    reported: list[LLMUsageEvent] = []
    monkeypatch.setattr(ai, "get_settings", lambda: _dummy_settings())
    monkeypatch.setattr(
        ai,
        "report_llm_usage_sync",
        lambda event: reported.append(event) or True,
    )

    from google import genai

    class FakeClient:
        def __init__(self, api_key, http_options):
            self.models = SimpleNamespace(
                generate_content=lambda **kwargs: SimpleNamespace(
                    candidates=[],
                    text="grounded answer",
                    usage_metadata=SimpleNamespace(
                        prompt_token_count=500, candidates_token_count=200
                    ),
                )
            )

        def close(self):
            pass

    monkeypatch.setattr(genai, "Client", FakeClient)

    text = ai._chat_with_gemini(system_prompt="sys", user_prompt="user")
    assert text == "grounded answer"
    assert len(reported) == 1
    assert reported[0].feature == "legacy_chat"
    assert reported[0].input_tokens == 500
    assert reported[0].output_tokens == 200
    assert reported[0].status == "ok"


def test_openai_compatible_stream_requests_include_usage_and_reports_tokens(monkeypatch):
    reported: list[LLMUsageEvent] = []
    captured_kwargs: dict = {}

    async def fake_report(event: LLMUsageEvent) -> bool:
        reported.append(event)
        return True

    monkeypatch.setattr(llm_client, "report_llm_usage", fake_report)

    class FakeCompletions:
        async def create(self, **kwargs):
            captured_kwargs.update(kwargs)

            async def _gen():
                yield SimpleNamespace(usage=None)
                yield SimpleNamespace(usage=SimpleNamespace(prompt_tokens=120, completion_tokens=45))

            return _gen()

    adapter = llm_client.OpenAICompatibleAdapter(
        base_url="http://localhost:11434/v1",
        api_key="dummy",
        model="qwen3.5:4b",
    )
    adapter._client = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))

    async def _run():
        stream = await adapter.chat(messages=[{"role": "user", "content": "ping"}], stream=True)
        _ = [c async for c in stream]

    asyncio.run(_run())
    assert captured_kwargs.get("stream_options") == {"include_usage": True}
    assert len(reported) == 1
    assert reported[0].provider == "openai_compatible"
    assert reported[0].input_tokens == 120
    assert reported[0].output_tokens == 45
    assert reported[0].status == "ok"


def test_report_llm_usage_includes_cost_is_authoritative_when_true(monkeypatch):
    captured: list[dict] = []

    class DummyAsyncClient:
        def __init__(self, timeout: float):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url: str, headers: dict, json: dict):
            captured.append(json)
            return SimpleNamespace(status_code=200)

    monkeypatch.setattr(
        llm_usage_reporter,
        "get_settings",
        lambda: _dummy_settings(
            pasparto_base_url="https://pasparto.example",
            pasparto_api_key="secret-k",
        ),
    )
    monkeypatch.setattr(httpx, "AsyncClient", DummyAsyncClient)

    event = LLMUsageEvent(
        provider="google_chirp3_hd",
        model="chirp3-hd",
        feature="tts_chapter_synthesis",
        input_tokens=5000,
        output_tokens=0,
        cost_usd=0.0,
        latency_ms=300,
        cost_is_authoritative=True,
    )
    assert asyncio.run(report_llm_usage(event)) is True
    assert captured[0]["cost_is_authoritative"] is True
    assert captured[0]["cost_usd"] == 0.0
