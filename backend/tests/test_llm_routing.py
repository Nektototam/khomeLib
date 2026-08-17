import asyncio

from app.services.conversational.llm_client import LlmClient


class RecordingAdapter:
    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []
        self.model = "default-model"

    async def chat(self, messages, tools=None, stream=False, temperature=0.2, max_tokens=800, model=None):
        self.calls.append(
            {
                "tools": tools,
                "stream": stream,
                "model": model or self.model,
            }
        )
        return {"message": {"content": "ok", "tool_calls": []}}


def test_llm_client_routes_planning_and_synthesis_models() -> None:
    client = LlmClient(
        provider="template",
        model="default-model",
        planning_model="fast-local",
        synthesis_model="strong-synthesis",
    )
    adapter = RecordingAdapter()
    client._adapter = adapter

    async def _run() -> None:
        await client.chat(
            messages=[{"role": "user", "content": "Сравни стоиков и Ницше"}],
            tools=[{"type": "function", "function": {"name": "search_library"}}],
            stream=False,
        )

    asyncio.run(_run())

    assert [call["model"] for call in adapter.calls] == ["fast-local", "strong-synthesis"]
    assert adapter.calls[0]["tools"] is not None
    assert adapter.calls[1]["tools"] is None


def test_llm_client_uses_default_model_when_profiles_are_empty() -> None:
    client = LlmClient(provider="template", model="qwen3.5:4b")
    adapter = RecordingAdapter()
    client._adapter = adapter

    async def _run() -> None:
        await client.chat(messages=[{"role": "user", "content": "Привет"}], stream=False)

    asyncio.run(_run())

    assert adapter.calls == [
        {"tools": None, "stream": False, "model": "qwen3.5:4b"},
    ]
