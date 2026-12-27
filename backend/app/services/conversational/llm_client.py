"""
LLM Client abstraction for the conversational core.

Supports:
- Direct Google Gemini via the native ``google-genai`` SDK
- Any OpenAI-compatible endpoint via the ``openai`` package
- Deterministic ``template`` provider for tests, CI, and unconfigured dev

Designed to be config-driven so model/provider can be swapped in settings
without changing conversational logic.

The client handles:
- Two-tier model routing (fast planning vs. fast/strong synthesis)
- Tool loop (planning -> parallel execution -> final answer)
- Streaming
- Fallbacks when model skips tools
"""

from __future__ import annotations

import json
import logging
import time
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Any, Literal

from app.services.llm_usage_reporter import (
    LLMUsageEvent,
    calculate_cost_usd,
    report_llm_usage,
)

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


def normalize_gemini_model_name(model: str) -> str:
    """Normalize a Gemini model identifier (supports 'gemini:...' or 'models/...')."""
    normalized = (model or "").strip()
    if normalized.startswith("gemini:"):
        normalized = normalized[len("gemini:") :].strip()
    if normalized.startswith("models/"):
        normalized = normalized[len("models/") :].strip()
    return normalized


def _convert_openai_tools_to_gemini(tools: list[dict[str, Any]]) -> list[Any]:
    from google.genai import types

    declarations: list[types.FunctionDeclaration] = []
    for tool in tools:
        fn = tool.get("function") if isinstance(tool, dict) else None
        if not isinstance(fn, dict):
            continue
        name = fn.get("name")
        if not name:
            continue
        declarations.append(
            types.FunctionDeclaration(
                name=name,
                description=fn.get("description") or "",
                parameters_json_schema=fn.get("parameters"),
            )
        )
    return [types.Tool(function_declarations=declarations)] if declarations else []


def _parse_tool_result_dict(content: Any) -> dict[str, Any]:
    if isinstance(content, dict):
        return content
    if isinstance(content, str):
        try:
            parsed = json.loads(content)
            if isinstance(parsed, dict):
                return parsed
            return {"result": parsed}
        except ValueError:
            return {"result": content}
    return {"result": content}


def _convert_messages_to_gemini(
    messages: list[dict[str, Any]],
) -> tuple[str | None, list[Any]]:
    from google.genai import types

    system_parts: list[str] = []
    contents: list[types.Content] = []
    tool_call_names: dict[str, str] = {}
    pending_tool_parts: list[types.Part] = []

    def _flush_tool_parts() -> None:
        if pending_tool_parts:
            contents.append(types.Content(role="user", parts=list(pending_tool_parts)))
            pending_tool_parts.clear()

    for msg in messages:
        role = msg.get("role")
        if role == "system":
            text = str(msg.get("content") or "").strip()
            if text:
                system_parts.append(text)
            continue

        if role == "tool":
            tool_call_id = msg.get("tool_call_id")
            fn_name = msg.get("name") or (
                tool_call_names.get(str(tool_call_id)) if tool_call_id else None
            ) or "unknown"
            resp_dict = _parse_tool_result_dict(msg.get("content"))
            pending_tool_parts.append(
                types.Part.from_function_response(name=fn_name, response=resp_dict)
            )
            continue

        _flush_tool_parts()

        if role == "user":
            text = str(msg.get("content") or "")
            contents.append(types.Content(role="user", parts=[types.Part.from_text(text=text)]))
            continue

        if role == "assistant":
            tool_calls = msg.get("tool_calls") or []
            for tc in tool_calls:
                if isinstance(tc, dict):
                    tc_id = tc.get("id")
                    fn = tc.get("function") or {}
                    fn_name = fn.get("name")
                else:
                    tc_id = getattr(tc, "id", None)
                    fn = getattr(tc, "function", None)
                    fn_name = getattr(fn, "name", None) if fn is not None else None
                if tc_id and fn_name:
                    tool_call_names[str(tc_id)] = str(fn_name)

            raw_gemini_content = msg.get("_gemini_content")
            if raw_gemini_content is not None:
                contents.append(raw_gemini_content)
                continue

            parts: list[types.Part] = []
            text = msg.get("content")
            if isinstance(text, str) and text:
                parts.append(types.Part.from_text(text=text))
            for tc in tool_calls:
                if isinstance(tc, dict):
                    fn = tc.get("function") or {}
                    fn_name = fn.get("name")
                    raw_args = fn.get("arguments", "{}")
                else:
                    fn = getattr(tc, "function", None)
                    fn_name = getattr(fn, "name", None) if fn is not None else None
                    raw_args = getattr(fn, "arguments", "{}") if fn is not None else "{}"
                if not fn_name:
                    continue
                if isinstance(raw_args, str):
                    try:
                        args_dict = json.loads(raw_args) if raw_args else {}
                    except ValueError:
                        args_dict = {}
                elif isinstance(raw_args, dict):
                    args_dict = raw_args
                else:
                    args_dict = {}
                if not isinstance(args_dict, dict):
                    args_dict = {}
                parts.append(types.Part.from_function_call(name=str(fn_name), args=args_dict))
            if parts:
                contents.append(types.Content(role="model", parts=parts))

    _flush_tool_parts()
    system_instruction = "\n\n".join(system_parts) if system_parts else None
    return system_instruction, contents


class GeminiAdapter(BaseLlmAdapter):
    """Native adapter for Google Gemini via the ``google-genai`` SDK."""

    def __init__(
        self,
        api_key: str,
        model: str,
        base_url: str = "",
        timeout: float = 120.0,
        reasoning_effort: str = "low",
        reasoning_max_tokens: int = 0,
    ):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.strip()
        self.timeout = max(5.0, float(timeout))
        self.reasoning_effort = reasoning_effort
        self.reasoning_max_tokens = reasoning_max_tokens
        self._client: Any = None

    def _get_client(self) -> Any:
        if not self.api_key.strip():
            raise ValueError(
                "Gemini API key is not configured. Set KHOMELIB_GEMINI_API_KEY."
            )
        if self._client is None:
            from google import genai
            from google.genai import types

            http_opts_kwargs: dict[str, Any] = {
                "timeout": int(self.timeout * 1000),
            }
            if self.base_url:
                http_opts_kwargs["base_url"] = self.base_url
            self._client = genai.Client(
                api_key=self.api_key.strip(),
                http_options=types.HttpOptions(**http_opts_kwargs),
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            aio = getattr(self._client, "aio", None)
            aio_aclose = getattr(aio, "aclose", None) if aio is not None else None
            if callable(aio_aclose):
                await aio_aclose()
            close = getattr(self._client, "close", None)
            if callable(close):
                close()
            self._client = None

    def _build_thinking_config(
        self, *, is_planning: bool, model_name: str = ""
    ) -> Any:
        from google.genai import types

        is_lite = "lite" in model_name.lower()
        minimal_or_low = (
            types.ThinkingLevel.MINIMAL if is_lite else types.ThinkingLevel.LOW
        )

        if is_planning:
            return types.ThinkingConfig(thinking_level=minimal_or_low)

        if self.reasoning_max_tokens > 0:
            return types.ThinkingConfig(thinking_budget=self.reasoning_max_tokens)

        effort = (self.reasoning_effort or "low").lower()
        level_map = {
            "none": minimal_or_low,
            "minimal": minimal_or_low,
            "low": types.ThinkingLevel.LOW,
            "medium": types.ThinkingLevel.MEDIUM,
            "high": types.ThinkingLevel.HIGH,
            "xhigh": types.ThinkingLevel.HIGH,
        }
        level = level_map.get(effort, types.ThinkingLevel.LOW)
        return types.ThinkingConfig(thinking_level=level)

    @staticmethod
    def _extract_parts_from_candidate_content(
        candidate_content: Any,
    ) -> tuple[str, list[dict[str, Any]]]:
        parts = getattr(candidate_content, "parts", None) or []
        text_chunks: list[str] = []
        tool_calls: list[dict[str, Any]] = []
        for idx, part in enumerate(parts):
            part_text = getattr(part, "text", None)
            if part_text and not getattr(part, "thought", False):
                text_chunks.append(part_text)
            fc = getattr(part, "function_call", None)
            if fc is not None:
                fc_id = getattr(fc, "id", None) or f"gemini_call_{idx}"
                fc_args = dict(getattr(fc, "args", None) or {})
                tool_calls.append(
                    {
                        "id": fc_id,
                        "type": "function",
                        "function": {
                            "name": fc.name,
                            "arguments": json.dumps(fc_args, ensure_ascii=False),
                        },
                    }
                )
        return "".join(text_chunks), tool_calls

    async def chat(
        self,
        messages,
        tools=None,
        stream=False,
        temperature=0.2,
        max_tokens=800,
        model=None,
        response_schema: Any = None,
    ):
        from google.genai import types

        client = self._get_client()
        resolved_model = normalize_gemini_model_name(model or self.model)
        system_instruction, contents = _convert_messages_to_gemini(messages)

        config_kwargs: dict[str, Any] = {
            "temperature": temperature,
            "max_output_tokens": max_tokens,
            "thinking_config": self._build_thinking_config(
                is_planning=bool(tools), model_name=resolved_model
            ),
        }
        if system_instruction:
            config_kwargs["system_instruction"] = system_instruction
        if tools:
            gemini_tools = _convert_openai_tools_to_gemini(tools)
            if gemini_tools:
                config_kwargs["tools"] = gemini_tools
        if response_schema is not None:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_schema"] = response_schema

        config = types.GenerateContentConfig(**config_kwargs)
        feature = "chat_planning" if tools else "chat"
        started = time.perf_counter()

        if not stream:
            try:
                resp = await client.aio.models.generate_content(
                    model=resolved_model,
                    contents=contents,
                    config=config,
                )
            except Exception:
                await report_llm_usage(
                    LLMUsageEvent(
                        provider="gemini",
                        model=resolved_model,
                        feature=feature,
                        input_tokens=0,
                        output_tokens=0,
                        cost_usd=0.0,
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        status="error",
                    )
                )
                raise

            usage = getattr(resp, "usage_metadata", None)
            input_tokens = int(getattr(usage, "prompt_token_count", 0) or 0)
            output_tokens = int(getattr(usage, "candidates_token_count", 0) or 0)
            await report_llm_usage(
                LLMUsageEvent(
                    provider="gemini",
                    model=resolved_model,
                    feature=feature,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    cost_usd=calculate_cost_usd(input_tokens, output_tokens, resolved_model),
                    latency_ms=int((time.perf_counter() - started) * 1000),
                    status="ok",
                )
            )
            candidates = getattr(resp, "candidates", None) or []
            candidate_content = getattr(candidates[0], "content", None) if candidates else None
            if candidate_content is not None:
                visible_text, tool_calls = self._extract_parts_from_candidate_content(
                    candidate_content
                )
            else:
                visible_text = getattr(resp, "text", None) or ""
                tool_calls = []
            result: dict[str, Any] = {
                "message": {"content": visible_text, "tool_calls": tool_calls},
            }
            if candidate_content is not None:
                result["_gemini_content"] = candidate_content
            return result

        async def _stream():
            input_tokens = 0
            output_tokens = 0
            stream_status: Literal["ok", "error"] = "ok"
            try:
                stream_resp = await client.aio.models.generate_content_stream(
                    model=resolved_model,
                    contents=contents,
                    config=config,
                )
                async for chunk in stream_resp:
                    usage = getattr(chunk, "usage_metadata", None)
                    if usage is not None:
                        in_val = getattr(usage, "prompt_token_count", None)
                        out_val = getattr(usage, "candidates_token_count", None)
                        if in_val is not None:
                            input_tokens = int(in_val)
                        if out_val is not None:
                            output_tokens = int(out_val)
                    candidates = getattr(chunk, "candidates", None) or []
                    candidate_content = (
                        getattr(candidates[0], "content", None) if candidates else None
                    )
                    if candidate_content is not None:
                        text, _ = self._extract_parts_from_candidate_content(candidate_content)
                    else:
                        text = getattr(chunk, "text", None) or ""
                    if text:
                        yield {"message": {"content": text}}
            except Exception:
                stream_status = "error"
                raise
            finally:
                await report_llm_usage(
                    LLMUsageEvent(
                        provider="gemini",
                        model=resolved_model,
                        feature=feature,
                        input_tokens=input_tokens,
                        output_tokens=output_tokens,
                        cost_usd=calculate_cost_usd(input_tokens, output_tokens, resolved_model),
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        status=stream_status,
                    )
                )

        return _stream()


class OpenAICompatibleAdapter(BaseLlmAdapter):
    """Adapter for any OpenAI-compatible fallback endpoint."""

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

        if not self.base_url.strip():
            raise ValueError(
                "OpenAI-compatible base_url is not configured. "
                "Set KHOMELIB_OPENAI_COMPATIBLE_BASE_URL."
            )
        if self._client is None:
            self._client = AsyncOpenAI(
                base_url=self.base_url,
                api_key=self.api_key or "not-needed",
                default_headers=self.default_headers,
                timeout=self.timeout,
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.close()
            self._client = None

    @staticmethod
    def _sanitize_messages(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
        sanitized: list[dict[str, Any]] = []
        for msg in messages:
            if isinstance(msg, dict):
                sanitized.append(
                    {k: v for k, v in msg.items() if not str(k).startswith("_")}
                )
            else:
                sanitized.append(msg)
        return sanitized

    async def chat(
        self,
        messages,
        tools=None,
        stream=False,
        temperature=0.2,
        max_tokens=800,
        model=None,
        response_schema: Any = None,
    ):
        client = self._get_client()

        resolved_model = model or self.model
        feature = "chat_planning" if tools else "chat"
        started = time.perf_counter()
        kwargs: dict[str, Any] = {
            "model": resolved_model,
            "messages": self._sanitize_messages(messages),
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if stream:
            kwargs["stream_options"] = {"include_usage": True}
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"

        if not stream:
            try:
                resp = await client.chat.completions.create(**kwargs)
            except Exception:
                await report_llm_usage(
                    LLMUsageEvent(
                        provider="openai_compatible",
                        model=resolved_model,
                        feature=feature,
                        input_tokens=0,
                        output_tokens=0,
                        cost_usd=0.0,
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        status="error",
                    )
                )
                raise

            usage = getattr(resp, "usage", None)
            input_tokens = int(getattr(usage, "prompt_tokens", 0) or 0)
            output_tokens = int(getattr(usage, "completion_tokens", 0) or 0)
            await report_llm_usage(
                LLMUsageEvent(
                    provider="openai_compatible",
                    model=resolved_model,
                    feature=feature,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    cost_usd=calculate_cost_usd(input_tokens, output_tokens, resolved_model),
                    latency_ms=int((time.perf_counter() - started) * 1000),
                    status="ok",
                )
            )
            return resp

        async def _openai_stream():
            input_tokens = 0
            output_tokens = 0
            stream_status: Literal["ok", "error"] = "ok"
            try:
                stream_resp = await client.chat.completions.create(**kwargs)
                async for chunk in stream_resp:
                    usage = getattr(chunk, "usage", None)
                    if usage is not None:
                        in_val = getattr(usage, "prompt_tokens", None)
                        out_val = getattr(usage, "completion_tokens", None)
                        if in_val is not None:
                            input_tokens = int(in_val)
                        if out_val is not None:
                            output_tokens = int(out_val)
                    yield chunk
            except Exception:
                stream_status = "error"
                raise
            finally:
                await report_llm_usage(
                    LLMUsageEvent(
                        provider="openai_compatible",
                        model=resolved_model,
                        feature=feature,
                        input_tokens=input_tokens,
                        output_tokens=output_tokens,
                        cost_usd=calculate_cost_usd(input_tokens, output_tokens, resolved_model),
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        status=stream_status,
                    )
                )

        return _openai_stream()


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
        response_schema: Any = None,
    ):
        # Extract last user content for a minimal echo-like grounded reply
        last_user = ""
        for m in reversed(messages or []):
            if m.get("role") == "user":
                last_user = str(m.get("content", ""))[:200]
                break

        content = (
            "Это шаблонный (template) режим conversational чата. "
            "Настоящая модель не сконфигурирована (используй gemini или openai_compatible). "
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
    - Choose provider based on settings (gemini, openai_compatible, or template)
    - Run the tool loop (planning -> execute -> final) with two-tier model routing
    - Stream final answer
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

        if provider == "gemini":
            self._adapter = GeminiAdapter(model=model, **provider_kwargs)
        elif provider == "openai_compatible":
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

        timeout = max(5.0, float(settings.ai_chat_timeout_seconds))

        if provider == "gemini":
            kwargs: dict[str, Any] = {
                "api_key": settings.gemini_api_key,
                "base_url": settings.gemini_base_url,
                "timeout": timeout,
                "reasoning_effort": settings.ai_chat_reasoning_effort,
                "reasoning_max_tokens": settings.ai_chat_reasoning_max_tokens,
            }
        elif provider == "openai_compatible":
            kwargs = {
                "base_url": settings.openai_compatible_base_url,
                "api_key": settings.openai_compatible_api_key,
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
        synthesis_tier: Literal["fast", "strong"] | None = None,
        response_schema: Any = None,
    ) -> Any:
        """
        Main entry point. Runs a full tool loop when tools are provided.
        tool_executor signature: async def execute(tc: dict | object) -> str | dict
        """
        target_synthesis_model = (
            self.planning_model if synthesis_tier == "fast" else self.synthesis_model
        )
        extra_kwargs: dict[str, Any] = {}
        if response_schema is not None:
            extra_kwargs["response_schema"] = response_schema

        if tools is None:
            # Simple case – no tools requested
            return await self._adapter.chat(
                messages=messages,
                stream=stream,
                temperature=temperature,
                max_tokens=max_tokens,
                model=target_synthesis_model,
                **extra_kwargs,
            )

        # Full tool loop
        current_messages = list(messages)

        # Planning turn
        planning_resp = await self._adapter.chat(
            messages=current_messages,
            tools=tools,
            stream=False,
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
        else:  # Dict style (Gemini / Template)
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
            assistant_entry: dict[str, Any] = {
                "role": "assistant",
                "content": assistant_content,
                "tool_calls": serialized_tool_calls,
            }
            if isinstance(planning_resp, dict) and "_gemini_content" in planning_resp:
                assistant_entry["_gemini_content"] = planning_resp["_gemini_content"]
            current_messages.append(assistant_entry)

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
                model=target_synthesis_model,
                **extra_kwargs,
            )
            return final_resp

        # Model returned a direct text answer without tools: avoid a redundant second
        # request when planning and synthesis share the same model.
        if (
            self.planning_model == target_synthesis_model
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
            model=target_synthesis_model,
            **extra_kwargs,
        )

    async def aclose(self) -> None:
        aclose = getattr(self._adapter, "aclose", None)
        if callable(aclose):
            await aclose()


# Convenience factory used by services
def get_llm_client() -> LlmClient:
    return LlmClient.from_settings()


def _delta_from_chunk(chunk: Any) -> str:
    """Extract a visible text delta from a Gemini, OpenAI, or template stream chunk."""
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

