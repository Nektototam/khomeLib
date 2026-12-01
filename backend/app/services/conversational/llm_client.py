"""
LLM Client abstraction for the conversational core.

Supports:
- Native Ollama (via direct /api/chat, matching our diagnostic script style)
- OpenAI-compatible providers (OpenRouter, etc.) via the openai package

Designed to be config-driven so model/provider can be swapped in settings
without changing conversational logic.

The client handles:
- Tool loop (planning + execution + final)
- Streaming
- Personal context + memory injection (passed in by caller)
- Fallbacks (if model skips tools, still do grounded synthesis in final prompt)

Usage example (will be wired into chat_service):
    client = LlmClient.from_settings()
    response = await client.chat(
        messages=[...],  # already with personal + memory + chunks
        tools=TOOLS,
        stream=True,
    )

See experiment scripts for the exact prompt + tool schemas that work.
"""

from __future__ import annotations

import json
import logging
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Any

logger = logging.getLogger(__name__)

# === A.2 tool set (DECIDED 2026-06-13) ===
# Minimal, orthogonal surface (4 tools). Local models pick the wrong tool when given
# many overlapping tools, so variations (synthesis depth, mood, thematic links) are
# expressed as parameters/modes, not separate tools. See contracts/chat-tools.md.

SEARCH_PERSONAL_TOOL = {
    "type": "function",
    "function": {
        "name": "search_personal_context",
        "description": (
            "Поиск в личных заметках, выделениях, истории чтения и прошлых разговорах "
            "пользователя. Самый приоритетный слой — используй первым."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer", "default": 5},
            },
            "required": ["query"],
        },
    },
}

SEARCH_LIBRARY_TOOL = {
    "type": "function",
    "function": {
        "name": "search_library",
        "description": (
            "Поиск книг по смыслу, теме, настроению, автору или эпохе по всей библиотеке "
            "(600k+). Возвращает книги с оценками, НЕ полный текст — для текста используй "
            "retrieve_chunks."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "mood": {
                    "type": "string",
                    "description": "Опц. настроение: лёгкое, мрачное, вдохновляющее и т.д.",
                },
                "thematic": {
                    "type": "boolean",
                    "default": False,
                    "description": (
                        "Если true — найти книги, тематически близкие к seed_book_ids, "
                        "а не по произвольному запросу."
                    ),
                },
                "seed_book_ids": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Список id книг-якорей для thematic поиска.",
                },
                "filters": {
                    "type": "object",
                    "description": "Опц. author, language, genre, year_range",
                },
                "max_results": {"type": "integer", "default": 20},
            },
            "required": ["query"],
        },
    },
}

RETRIEVE_CHUNKS_TOOL = {
    "type": "function",
    "function": {
        "name": "retrieve_chunks",
        "description": (
            "Извлечь реальные текстовые фрагменты (чанки) из конкретных книг по под-запросу. "
            "Используй после поиска книг, когда нужны цитаты или глубокий анализ. Работает и по "
            "непрочитанным книгам (on-demand)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "book_ids": {"type": "array", "items": {"type": "string"}},
                "query": {
                    "type": "string",
                    "description": "Что именно ищем внутри этих книг",
                },
                "limit": {"type": "integer", "default": 8},
                "cross_book": {
                    "type": "boolean",
                    "default": False,
                    "description": (
                        "Если true — оптимизировать выдачу для кросс-книжного синтеза "
                        "(группировка по книге, атрибуция голосов)."
                    ),
                },
                "depth": {
                    "type": "string",
                    "enum": ["light", "medium", "deep"],
                    "default": "light",
                    "description": "Бюджет on-demand материализации и числа чанков.",
                },
            },
            "required": ["book_ids", "query"],
        },
    },
}

SUGGEST_ACTION_TOOL = {
    "type": "function",
    "function": {
        "name": "suggest_action",
        "description": (
            "Предложить пользователю действие в виде кнопки. Не выполняет действие напрямую — "
            "пользователь подтверждает кликом."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "action_type": {
                    "type": "string",
                    "enum": [
                        "open_passage",
                        "open_book",
                        "create_note",
                        "highlight",
                        "add_to_selection",
                    ],
                },
                "content_item_id": {"type": "string"},
                "locator": {
                    "type": "object",
                    "description": "Для open_passage/highlight: точный локатор (segmentIndex).",
                },
                "text_snippet": {
                    "type": "string",
                    "description": "Для create_note/highlight: текст.",
                },
                "reason": {
                    "type": "string",
                    "description": "Почему это действие полезно сейчас.",
                },
                "conversation_context": {
                    "type": "string",
                    "description": (
                        "ОБЯЗАТЕЛЬНО для open_passage/open_book: контекст для бесшовного "
                        "возврата в чат."
                    ),
                },
            },
            "required": ["action_type", "content_item_id", "reason"],
        },
    },
}

DEFAULT_TOOLS = [
    SEARCH_PERSONAL_TOOL,
    SEARCH_LIBRARY_TOOL,
    RETRIEVE_CHUNKS_TOOL,
    SUGGEST_ACTION_TOOL,
]


class BaseLlmAdapter(ABC):
    """Base adapter for different LLM providers."""

    @abstractmethod
    async def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        stream: bool = False,
        temperature: float = 0.2,
        max_tokens: int = 800,
        model: str | None = None,
    ) -> Any:
        """Return either a full response or an async iterator of chunks."""
        pass


def _normalize_keep_alive(value: Any) -> int | str:
    if isinstance(value, str):
        stripped = value.strip()
        try:
            return int(stripped)
        except ValueError:
            return stripped
    return value


class NativeOllamaAdapter(BaseLlmAdapter):
    """Adapter for native Ollama /api/chat using httpx.AsyncClient for true async."""

    def __init__(
        self,
        base_url: str,
        model: str,
        keep_alive: str | int = "-1",
        timeout: float = 300.0,
    ):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.keep_alive = _normalize_keep_alive(keep_alive)
        self.timeout = max(5.0, float(timeout))

    async def chat(
        self,
        messages,
        tools=None,
        stream=False,
        temperature=0.2,
        max_tokens=800,
        model=None,
    ):
        import httpx

        payload: dict[str, Any] = {
            "model": model or self.model,
            "messages": messages,
            "stream": stream,
            "think": False,
            "keep_alive": self.keep_alive,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
        }
        if tools:
            payload["tools"] = tools

        url = f"{self.base_url}/api/chat"

        if not stream:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    url,
                    json=payload,
                    headers={"Content-Type": "application/json"},
                )
                resp.raise_for_status()
                return resp.json()

        # True async streaming: yield parsed JSON chunks as they arrive.
        async def _stream():
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                async with client.stream(
                    "POST",
                    url,
                    json=payload,
                    headers={"Content-Type": "application/json"},
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        line = line.strip()
                        if line:
                            yield json.loads(line)

        return _stream()


class OpenAICompatibleAdapter(BaseLlmAdapter):
    """Adapter for OpenRouter / any OpenAI-compatible endpoint."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        default_headers: dict[str, str] | None = None,
        timeout: float = 300.0,
    ):
        self.base_url = base_url
        self.api_key = api_key
        self.model = model
        self.default_headers = default_headers or {}
        self.timeout = max(5.0, float(timeout))
        self._client: Any = None

    def _get_client(self):
        from openai import AsyncOpenAI

        if self._client is None:
            self._client = AsyncOpenAI(
                base_url=self.base_url,
                api_key=self.api_key,
                default_headers=self.default_headers,
                timeout=self.timeout,
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.close()
            self._client = None

    async def chat(
        self,
        messages,
        tools=None,
        stream=False,
        temperature=0.2,
        max_tokens=800,
        model=None,
    ):
        client = self._get_client()

        kwargs = {
            "model": model or self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"

        return await client.chat.completions.create(**kwargs)


class NektoAdapter(OpenAICompatibleAdapter):
    """Adapter for the central nekto-ai gateway."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout: float = 300.0,
    ):
        normalized = base_url.rstrip("/")
        super().__init__(
            base_url=f"{normalized}/v1",
            api_key=api_key,
            model=model,
            default_headers={"X-Project-Id": "khomeLib"},
            timeout=timeout,
        )


class TemplateAdapter(BaseLlmAdapter):
    """Deterministic template provider for tests, dev, and when no LLM is configured.

    Returns a grounded-style message without calling any external model.
    Used to keep the conversational endpoint always reachable.
    """

    def __init__(self, model: str = "template"):
        self.model = model

    async def chat(
        self,
        messages,
        tools=None,
        stream=False,
        temperature=0.2,
        max_tokens=800,
        model=None,
    ):
        # Extract last user content for a minimal echo-like grounded reply
        last_user = ""
        for m in reversed(messages or []):
            if m.get("role") == "user":
                last_user = str(m.get("content", ""))[:200]
                break

        content = (
            "Это шаблонный (template) режим conversational чата. "
            "Настоящая модель не сконфигурирована (используй ollama или openrouter). "
            f"Твой запрос: {last_user}. "
            "В продакшене здесь будет полный tool-loop + личный контекст + "
            "синтез с точными цитатами."
        )

        # Mimic the dict style that chat_service already handles for non-OpenAI responses
        if stream:
            # For streaming template yield the whole content as one chunk.
            async def _s():
                yield {"message": {"content": content}}
            return _s()
        return {"message": {"content": content}}


class LlmClient:
    """
    High-level client used by conversational services.

    Responsibilities:
    - Choose provider based on settings (or future routing)
    - Run the tool loop (planning → execute → final)
    - Stream final answer
    - Inject context (personal + memory + retrieved) – caller is responsible for assembly
    - Provide graceful fallback when model doesn't call tools
    """

    def __init__(
        self,
        provider: str,
        model: str,
        planning_model: str | None = None,
        synthesis_model: str | None = None,
        **provider_kwargs,
    ):
        self.provider = provider
        self.model = model
        self.planning_model = planning_model or model
        self.synthesis_model = synthesis_model or model
        self._adapter: BaseLlmAdapter

        if provider == "ollama":
            self._adapter = NativeOllamaAdapter(model=model, **provider_kwargs)
        elif provider in ("openrouter", "openai_compatible"):
            self._adapter = OpenAICompatibleAdapter(model=model, **provider_kwargs)
        elif provider == "nekto":
            self._adapter = NektoAdapter(model=model, **provider_kwargs)
        elif provider == "template":
            self._adapter = TemplateAdapter(model=model)
        else:
            raise ValueError(f"Unsupported LLM provider: {provider}")

    @classmethod
    def from_settings(cls):
        """Factory that reads from the existing application config."""
        from app.core.config import get_settings

        settings = get_settings()

        provider = settings.ai_chat_provider
        model = settings.ai_chat_model

        timeout = max(5.0, float(settings.ai_chat_timeout_seconds))

        if provider == "ollama":
            kwargs = {
                "base_url": settings.ollama_base_url,
                "keep_alive": settings.ai_chat_keep_alive,
                "timeout": timeout,
            }
        elif provider == "openrouter":
            default_headers: dict[str, str] = {}
            if settings.openrouter_site_url:
                default_headers["HTTP-Referer"] = settings.openrouter_site_url
            if settings.openrouter_site_name:
                default_headers["X-Title"] = settings.openrouter_site_name
            kwargs = {
                "base_url": settings.openrouter_base_url,
                "api_key": settings.openrouter_api_key,
                "default_headers": default_headers,
                "timeout": timeout,
            }
        elif provider == "nekto":
            kwargs = {
                "base_url": settings.nekto_ai_base_url,
                "api_key": settings.nekto_ai_api_key,
                "timeout": timeout,
            }
        else:
            # template / deterministic fallback for tests and unconfigured backends
            kwargs = {}

        return cls(
            provider=provider,
            model=model,
            planning_model=(settings.ai_chat_model_fast or "").strip() or model,
            synthesis_model=(settings.ai_chat_model_strong or "").strip() or model,
            **kwargs,
        )

    async def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        stream: bool = True,
        temperature: float = 0.2,
        max_tokens: int = 800,
        tool_executor: Any = None,
    ) -> Any:
        """
        Main entry point. Runs a full tool loop when tools are provided.
        tool_executor signature: async def execute(tc: dict | object) -> str | dict
        """

        if tools is None:
            # Simple case – no tools requested
            return await self._adapter.chat(
                messages=messages,
                stream=stream,
                temperature=temperature,
                max_tokens=max_tokens,
                model=self.synthesis_model,
            )

        # Full tool loop (the pattern from our diagnostic scripts)
        current_messages = list(messages)

        # Planning turn
        planning_resp = await self._adapter.chat(
            messages=current_messages,
            tools=tools,
            stream=False,           # planning is usually non-streaming
            temperature=temperature,
            max_tokens=max_tokens,
            model=self.planning_model,
        )

        assistant_content: str | None = None
        if hasattr(planning_resp, "choices"):  # OpenAI style
            choices = getattr(planning_resp, "choices", None) or []
            if choices:
                msg = choices[0].message
                assistant_content = getattr(msg, "content", None)
                tool_calls = list(getattr(msg, "tool_calls", None) or [])
            else:
                tool_calls = []
        else:  # Native Ollama style
            msg = planning_resp.get("message", {}) if isinstance(planning_resp, dict) else {}
            if not isinstance(msg, dict):
                msg = {}
            assistant_content = msg.get("content")
            tool_calls = list(msg.get("tool_calls") or [])

        if tool_calls:
            serialized_tool_calls = [
                tc.model_dump(exclude_none=True) if hasattr(tc, "model_dump") else tc
                for tc in tool_calls
            ]
            current_messages.append({
                "role": "assistant",
                "content": assistant_content,
                "tool_calls": serialized_tool_calls,
            })

            # Agentic: execute independent tool_calls in parallel with best-effort retry.
            import asyncio

            async def _execute_one(tc: Any, attempt: int = 0) -> tuple[str | None, Any]:
                tool_call_id = tc.id if hasattr(tc, "id") else tc.get("id")
                if not tool_executor:
                    # Legacy mock
                    if hasattr(tc, "function"):
                        name = tc.function.name
                    else:
                        name = tc.get("function", {}).get("name")
                    return tool_call_id, {"status": "executed", "name": name}

                try:
                    is_async = (
                        asyncio.iscoroutinefunction(tool_executor)
                        or callable(tool_executor)
                        and asyncio.iscoroutinefunction(tool_executor.__call__)
                    )
                    result = await tool_executor(tc) if is_async else tool_executor(tc)
                    return tool_call_id, result
                except Exception as ex:
                    if attempt < 1:
                        # One retry after a short delay for transient failures.
                        await asyncio.sleep(0.2)
                        return await _execute_one(tc, attempt=attempt + 1)
                    return tool_call_id, {"error": f"tool execution failed: {ex}"}

            results = await asyncio.gather(*(_execute_one(tc) for tc in tool_calls))
            for tool_call_id, result in results:
                content = (
                    result
                    if isinstance(result, str)
                    else json.dumps(result, ensure_ascii=False)
                )
                current_messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call_id,
                    "content": content,
                })

            # Final generation (now stream the answer)
            final_resp = await self._adapter.chat(
                messages=current_messages,
                tools=None,
                stream=stream,
                temperature=temperature,
                max_tokens=max_tokens,
                model=self.synthesis_model,
            )
            return final_resp

        # Model returned a direct text answer without tools: avoid a redundant second
        # request when planning and synthesis share the same model.
        if (
            self.planning_model == self.synthesis_model
            and isinstance(assistant_content, str)
            and assistant_content.strip()
        ):
            return planning_resp

        # Different synthesis model (or empty planning response) -> run synthesis step
        # without an empty assistant placeholder containing "tool_calls": [].
        return await self._adapter.chat(
            messages=current_messages,
            tools=None,
            stream=stream,
            temperature=temperature,
            max_tokens=max_tokens,
            model=self.synthesis_model,
        )

    async def aclose(self) -> None:
        aclose = getattr(self._adapter, "aclose", None)
        if callable(aclose):
            await aclose()


# Convenience factory used by services
def get_llm_client() -> LlmClient:
    return LlmClient.from_settings()


def _delta_from_chunk(chunk: Any) -> str:
    """Extract a visible text delta from an Ollama, OpenAI, or template stream chunk."""
    if chunk is None:
        return ""
    if isinstance(chunk, dict):
        message = chunk.get("message") or {}
        if isinstance(message, dict) and message.get("content"):
            return str(message["content"])
        if chunk.get("content"):
            return str(chunk["content"])
        choices = chunk.get("choices") or []
        if choices:
            delta = choices[0].get("delta") or {}
            if isinstance(delta, dict) and delta.get("content"):
                return str(delta["content"])
            message = choices[0].get("message") or {}
            if isinstance(message, dict) and message.get("content"):
                return str(message["content"])
        return ""
    if hasattr(chunk, "choices"):
        choices = getattr(chunk, "choices", None) or []
        if not choices:
            return ""
        choice = choices[0]
        delta = getattr(choice, "delta", None)
        if delta is not None:
            return getattr(delta, "content", None) or ""
        message = getattr(choice, "message", None)
        if message is not None:
            return getattr(message, "content", None) or ""
    return ""


async def iter_assistant_text_deltas(response: Any) -> AsyncIterator[str]:
    """Normalize adapter stream/non-stream responses into incremental text deltas."""
    if response is None:
        return

    if hasattr(response, "__aiter__"):
        async for chunk in response:
            delta = _delta_from_chunk(chunk)
            if delta:
                yield delta
        return

    if hasattr(response, "choices"):
        choices = getattr(response, "choices", None) or []
        if not choices:
            return
        content = getattr(getattr(choices[0], "message", None), "content", None) or ""
        if content:
            yield content
        return

    if isinstance(response, dict):
        content = (
            (response.get("message") or {}).get("content")
            if isinstance(response.get("message"), dict)
            else None
        ) or response.get("content") or ""
        if content:
            yield str(content)

