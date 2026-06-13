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
from typing import Any, AsyncIterator, Dict, List, Optional

from app.core.config import get_settings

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
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        stream: bool = False,
        temperature: float = 0.2,
        max_tokens: int = 800,
    ) -> Any:
        """Return either a full response or an async iterator of chunks."""
        pass


class NativeOllamaAdapter(BaseLlmAdapter):
    """Adapter for native Ollama /api/chat (matches our diagnostic script)."""

    def __init__(self, base_url: str, model: str, keep_alive: str = "-1"):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.keep_alive = keep_alive

    async def chat(self, messages, tools=None, stream=False, temperature=0.2, max_tokens=800):
        # For simplicity in first implementation we use the synchronous urllib style
        # wrapped in a thread. In real code we can switch to httpx or the official ollama package.
        import asyncio
        from urllib.request import Request, urlopen

        payload = {
            "model": self.model,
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

        def _call():
            req = Request(
                f"{self.base_url}/api/chat",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urlopen(req, timeout=300) as resp:
                if not stream:
                    return json.loads(resp.read().decode("utf-8"))
                # Streaming – return list of chunks (we'll make it async-iterable below).
                # Note: for true token-by-token perceived streaming with native urllib we use a queue in the wrapper.
                chunks = []
                for raw_line in resp:
                    line = raw_line.decode("utf-8").strip()
                    if line:
                        chunks.append(json.loads(line))
                return chunks

        if not stream:
            return await asyncio.to_thread(_call)

        # Streaming for native: collect chunks in thread (full read happens there),
        # then replay them quickly via async generator.
        # This is "chunked" rather than pure live per-token (the socket read blocks until
        # response completes). For snappy perceived streaming prefer the OpenAICompatibleAdapter
        # (its SDK yields deltas as they arrive over the wire).
        # TODO(conversational): replace urllib with httpx.AsyncClient for true async streaming on Ollama too.
        chunks = await asyncio.to_thread(_call)

        async def _stream():
            for item in chunks or []:
                yield item

        return _stream()


class OpenAICompatibleAdapter(BaseLlmAdapter):
    """Adapter for OpenRouter / any OpenAI-compatible endpoint."""

    def __init__(self, base_url: str, api_key: str, model: str):
        self.base_url = base_url
        self.api_key = api_key
        self.model = model

    async def chat(self, messages, tools=None, stream=False, temperature=0.2, max_tokens=800):
        from openai import AsyncOpenAI

        client = AsyncOpenAI(base_url=self.base_url, api_key=self.api_key)

        kwargs = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"

        return await client.chat.completions.create(**kwargs)


class TemplateAdapter(BaseLlmAdapter):
    """Deterministic template provider for tests, dev, and when no LLM is configured.

    Returns a grounded-style message without calling any external model.
    Used to keep the conversational endpoint always reachable.
    """

    def __init__(self, model: str = "template"):
        self.model = model

    async def chat(self, messages, tools=None, stream=False, temperature=0.2, max_tokens=800):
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
            "В продакшене здесь будет полный tool-loop + личный контекст + синтез с точными цитатами."
        )

        # Mimic the dict style that chat_service already handles for non-OpenAI responses
        if stream:
            # For streaming template we just yield the whole thing as one chunk (tests rarely stream)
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

    def __init__(self, provider: str, model: str, **provider_kwargs):
        self.provider = provider
        self.model = model
        self._adapter: BaseLlmAdapter

        if provider == "ollama":
            self._adapter = NativeOllamaAdapter(model=model, **provider_kwargs)
        elif provider in ("openrouter", "openai_compatible"):
            self._adapter = OpenAICompatibleAdapter(model=model, **provider_kwargs)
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

        if provider == "ollama":
            kwargs = {
                "base_url": settings.ollama_base_url,
                "keep_alive": settings.ai_chat_keep_alive,
            }
        elif provider == "openrouter":
            kwargs = {
                "base_url": settings.openrouter_base_url,
                "api_key": settings.openrouter_api_key,
            }
        else:
            # template / deterministic fallback – supported for tests and when no LLM backend configured
            kwargs = {}

        return cls(provider=provider, model=model, **kwargs)

    async def chat(
        self,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        stream: bool = True,
        temperature: float = 0.2,
        max_tokens: int = 800,
        tool_executor: Any = None,  # async callable(tc) -> result content (str or json-serializable)
    ) -> Any:
        """
        Main entry point. Runs a full tool loop when tools are provided.
        If tool_executor is provided it will be awaited for each tool_call instead of the mock.
        tool_executor signature: async def execute(tc: dict | object) -> str | dict
        """

        if not tools:
            # Simple case – no tools requested
            return await self._adapter.chat(
                messages=messages,
                stream=stream,
                temperature=temperature,
                max_tokens=max_tokens,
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
        )

        if hasattr(planning_resp, "choices"):  # OpenAI style
            msg = planning_resp.choices[0].message
            tool_calls = msg.tool_calls or []
            current_messages.append({"role": "assistant", "content": msg.content, "tool_calls": tool_calls})
        else:  # Native Ollama style
            msg = planning_resp.get("message", {})
            tool_calls = msg.get("tool_calls") or []
            current_messages.append({"role": "assistant", "content": msg.get("content"), "tool_calls": tool_calls})

        if tool_calls:
            # Richer agentic: parallel support - LLM can request multiple tool_calls;
            # here we execute sequential (for simplicity/safety if dependent), but can use
            # asyncio.gather([executor(tc) for tc in tool_calls]) for independent (e.g. mood + links).
            # Recovery: error results allow LLM to fallback (e.g. to retrieval-time synth).
            for tc in tool_calls:
                if tool_executor:
                    try:
                        # Support both sync and async executors
                        import asyncio
                        if asyncio.iscoroutinefunction(tool_executor) or hasattr(tool_executor, "__call__") and asyncio.iscoroutinefunction(tool_executor.__call__):
                            result = await tool_executor(tc)
                        else:
                            result = tool_executor(tc)
                    except Exception as ex:
                        result = {"error": f"tool execution failed: {ex}"}
                else:
                    # Legacy mock (used in early skeleton)
                    name = tc.function.name if hasattr(tc, "function") else tc.get("function", {}).get("name")
                    result = {"status": "executed", "name": name}

                tool_call_id = tc.id if hasattr(tc, "id") else tc.get("id")
                current_messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call_id,
                    "content": json.dumps(result, ensure_ascii=False) if not isinstance(result, str) else result,
                })

            # Final generation (now stream the answer)
            final_resp = await self._adapter.chat(
                messages=current_messages,
                tools=None,
                stream=stream,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            return final_resp

        # Model decided not to use tools – still return a grounded final answer
        # (client-side fallback / retrieval-time synthesis)
        return await self._adapter.chat(
            messages=current_messages,
            tools=None,
            stream=stream,
            temperature=temperature,
            max_tokens=max_tokens,
        )


# Convenience factory used by services
def get_llm_client() -> LlmClient:
    return LlmClient.from_settings()
