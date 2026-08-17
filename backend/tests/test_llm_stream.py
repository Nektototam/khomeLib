import asyncio

from app.services.conversational.llm_client import iter_assistant_text_deltas


def test_iter_assistant_text_deltas_from_template_dict() -> None:
    async def _run() -> list[str]:
        return [
            delta
            async for delta in iter_assistant_text_deltas(
                {"message": {"content": "Шаблонный ответ"}}
            )
        ]

    assert asyncio.run(_run()) == ["Шаблонный ответ"]


def test_iter_assistant_text_deltas_from_async_stream() -> None:
    async def _stream():
        yield {"message": {"content": "При"}}
        yield {"message": {"content": "вет"}}

    async def _run() -> list[str]:
        return [delta async for delta in iter_assistant_text_deltas(_stream())]

    assert asyncio.run(_run()) == ["При", "вет"]
