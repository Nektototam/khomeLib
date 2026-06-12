#!/usr/bin/env python3
"""
Experiment: Conversational loop using *native* Ollama API (not OpenAI compat).

Why this script:
- Previous tests via `openai` client + /v1 were unreliable for gemma4:e4b-it-qat
  (no tool calls, empty responses, very high latency on rich prompts).
- Native /api/chat works much better for tool calling on this model/quant.
- The existing library chat in backend already uses native (ai.py).
- This is a prototype for how we should talk to Ollama from the new
  conversational services (chat_service + tools).

Goals of the experiment:
- Full multi-turn tool loop using native payload format.
- Personal context injected as highest priority.
- Use the exact tool schemas planned for spec 022 / conversational core.
- Streaming for the final answer (to match the good UX the user saw in direct chat).
- Minimal dependencies (stdlib + the same style as backend/app/services/ai.py).
- Easy to evolve into a real NativeOllamaClient for conversational/.

Run:
    python scripts/experiment_native_ollama.py
    # or with uv if you want to add the official ollama package later:
    # uv run --with ollama python scripts/experiment_native_ollama.py

Current model under test: gemma4:e4b-it-qat (the one the user just loaded).
"""

from __future__ import annotations

import argparse
import json
import time
from urllib.request import Request, urlopen
from typing import Any

# Parse model from CLI for easy experimentation (e.g. --model gemma4:e4b-it-qat --think)
parser = argparse.ArgumentParser(description="Native Ollama conversational experiment")
parser.add_argument("--model", default="gemma4:e4b-it-qat", help="Ollama model tag to test (e4b for this live streaming experiment)")
parser.add_argument("--think", action="store_true", help="Enable think mode (think: true) in native Ollama payload. Allows the model to do internal reasoning before deciding on tools or final answer.")
args = parser.parse_args()
MODEL = args.model

# =============================================================================
# Configuration (easy to tweak while experimenting)
# =============================================================================
OLLAMA_BASE_URL = "http://localhost:11434"
TEMPERATURE = 0.2
MAX_TOKENS_FINAL = 800
MAX_TOKENS_TOOL_TURN = 600
KEEP_ALIVE = -1          # keep model warm
THINK = args.think       # set via --think flag. Experiment showed that for e4b-it-qat in tool-use scenarios, think=true often leads to no tool calls and empty final content (model stays in internal reasoning). think=false was more reliable for structured tool calling + grounded synthesis.

# =============================================================================
# Project tool schemas (same as in conversational plans and test scripts)
# =============================================================================
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "synthesize_across_books",
            "description": "Синтезировать идеи по центральной мысли из нескольких книг. Используй для кросс-книжного анализа.",
            "parameters": {
                "type": "object",
                "properties": {
                    "central_idea": {"type": "string"},
                    "candidate_book_ids": {"type": "array", "items": {"type": "string"}, "nullable": True},
                    "depth": {"type": "string", "enum": ["light", "medium", "deep"], "default": "light"}
                },
                "required": ["central_idea"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "open_passage",
            "description": "Предложить открыть отрывок в ридере с сохранением контекста разговора.",
            "parameters": {
                "type": "object",
                "properties": {
                    "content_item_id": {"type": "string"},
                    "locator": {"type": "object"},
                    "reason": {"type": "string"},
                    "conversation_context": {"type": "string"}
                },
                "required": ["content_item_id", "locator", "reason"]
            }
        }
    }
]

# =============================================================================
# Test scenario data (same Nietzsche / Übermensch example we've been using)
# =============================================================================
PERSONAL_CONTEXT = """Личный контекст пользователя (высший приоритет):
- Заметка (2024-11-03): "Сверхчеловек у Ницше — это не господин над другими, а человек, который преодолел в себе стадное начало. Очень близко к идее из 'Заратустры' про мост."
- Выделение в 'Так говорил Заратустра': "Человек есть нечто, что должно превзойти себя."
- Сейчас в работе: 'Заратустра' (~40% прочитано)."""

CHUNKS = [
    {"book_id": "zarathustra-001", "title": "Так говорил Заратустра", "locator": {"segmentIndex": 87},
     "text": "Я учу вас о сверхчеловеке. Человек есть нечто, что должно превзойти себя..."},
    {"book_id": "zarathustra-001", "title": "Так говорил Заратустра", "locator": {"segmentIndex": 142},
     "text": "Сверхчеловек — это смысл земли..."},
    {"book_id": "beyond-good-evil-042", "title": "По ту сторону добра и зла", "locator": {"segmentIndex": 56},
     "text": "Не господство над другими, а господство над собой — вот путь."},
]

USER_QUERY = "Ницше что имел в виду, сказав, что его понятие сверхчеловека не поняли? Сделай подборку и синтез по моей заметке и этим чанкам."

SYSTEM_PROMPT = """Ты — Аристотель, AI-компаньон личной библиотеки пользователя.

Ты можешь использовать инструменты, чтобы сначала собрать информацию, а потом дать качественный финальный ответ.

Правила использования инструментов:
- Если запрос про синтез идей, сравнение, подборку или глубокое обсуждение из нескольких источников — предпочтительно сначала вызвать инструмент `synthesize_across_books`, чтобы получить хороший материал для ответа.
- Затем, на основе результата инструмента и личного контекста, дать финальный ответ.
- `open_passage` используй когда хочешь предложить открыть конкретный отрывок.
- Личный контекст всегда в приоритете — начинай с него.

Правила ответа:
- Отвечай **только** на основе предоставленного контекста и результатов инструментов.
- Всегда указывай точные локаторы (например segmentIndex).
- В финальном ответе **не выводи** сырой синтаксис инструментов в квадратных скобках и не имитируй function calls. Если предлагаешь действие — опиши его нормальным текстом или вызови инструмент `open_passage`.
- Отвечай по-русски, точно, глубоко, без воды.

Примеры (few-shot — повторяй этот паттерн):

Пример:
Пользователь: Личный контекст: Заметка 2024: "Сверхчеловек — это преодоление себя, а не власть над другими".
Чанки из Заратустры и "По ту сторону добра и зла" про самопреодоление.
Запрос: Сделай синтез. Что имел в виду Ницше?

Ассистент: Сначала вызываю инструмент synthesize_across_books.
(аргументы: central_idea = "Сверхчеловек как внутреннее самопреодоление, а не внешнее господство")

После результата инструмента:

Ассистент: Согласно твоей заметке 2024... 
Это подтверждается в "Так говорил Заратустра" (segmentIndex 87): "Человек есть нечто, что должно превзойти себя".
И в "По ту сторону добра и зла" (segmentIndex 56): "Не господство над другими, а господство над собой — вот путь."
Вывод: Ницше имел в виду именно внутреннюю работу.

Если хочешь углубиться — могу предложить открыть отрывок segmentIndex 87.

Правила (строго соблюдай):
- Если запрос про синтез, сравнение идей или подборку — первым делом вызывай synthesize_across_books. Ты ОБЯЗАН использовать инструмент для синтеза перед тем, как давать финальный ответ. Не давай прямой ответ без вызова инструмента.
- В финальном ответе никогда не пиши сырой tool-синтаксис и не используй [open_passage(...)]. Описывай действия нормальным текстом.
- Всегда начинай ответ с личного контекста.
- Используй точные segmentIndex.
"""

# Примечание для эксперимента (вариант 2):
# Добавлен мини-few-shot (2 примера). Цель — научить модель правильно выбирать инструмент
# и не сыпать tool-синтаксисом в финальный ответ. Если этот вариант даст стабильный tool call
# на synthesize + чистый финал — будем считать направление удачным.

# =============================================================================
# Native Ollama helpers (style copied from backend/app/services/ai.py)
# =============================================================================

def _resolve_keep_alive(value: str | int) -> int | str:
    if isinstance(value, (int, str)) and str(value) in {"-1", "0"}:
        return int(value)
    return value


def native_chat(
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None = None,
    stream: bool = False,
    max_tokens: int = 600,
    live_print: bool = False,
) -> dict[str, Any]:
    """
    Call Ollama native /api/chat.

    Returns the full response dict (for non-stream) or accumulates the last message (for stream=True).
    This is deliberately close to what the backend will need.

    live_print: if True and stream=True, print content chunks immediately as they arrive
                (simulates real-time streaming UX in a chat interface).
    """
    endpoint = f"{OLLAMA_BASE_URL.rstrip('/')}/api/chat"

    payload: dict[str, Any] = {
        "model": MODEL,
        "messages": messages,
        "stream": stream,
        "think": THINK,
        "keep_alive": _resolve_keep_alive(KEEP_ALIVE),
        "options": {
            "temperature": TEMPERATURE,
            "num_predict": max_tokens,
        },
    }
    if tools:
        payload["tools"] = tools

    req = Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    if not stream:
        with urlopen(req, timeout=180) as resp:
            return json.loads(resp.read().decode("utf-8"))

    # Streaming path: accumulate content + tool_calls (tool calls usually arrive in the last chunk(s))
    chunks: list[str] = []
    tool_calls: list[dict[str, Any]] = []
    last_message: dict[str, Any] = {}

    if live_print:
        print("\n[Live streaming final response — tokens appear as they are generated]\n", flush=True)

    with urlopen(req, timeout=180) as resp:
        for raw_line in resp:
            line = raw_line.decode("utf-8").strip()
            if not line:
                continue
            data = json.loads(line)
            msg = data.get("message") or {}
            if content := msg.get("content"):
                chunks.append(content)
                if live_print:
                    print(content, end="", flush=True)  # live output, like real chat
            if tc := msg.get("tool_calls"):
                tool_calls.extend(tc)
            if data.get("done"):
                last_message = msg
                break

    if live_print:
        print("\n\n[Stream complete]\n", flush=True)

    # Reconstruct a response similar to non-stream
    return {
        "message": {
            "role": "assistant",
            "content": "".join(chunks),
            "tool_calls": tool_calls or last_message.get("tool_calls"),
        },
        "done": True,
    }


def execute_tool(tool_call: dict[str, Any]) -> dict[str, Any]:
    """Mock tool executor — replace with real retrieval / memory later."""
    name = tool_call["function"]["name"]
    args_raw = tool_call["function"].get("arguments") or "{}"
    # Native Ollama sometimes returns arguments already parsed as dict,
    # while OpenAI compat always gives a JSON string.
    if isinstance(args_raw, dict):
        args = args_raw
    else:
        args = json.loads(args_raw)

    if name == "synthesize_across_books":
        return {
            "synthesis": "Согласно личной заметке и предоставленным чанкам: Сверхчеловек — это внутренняя работа (преодоление в себе стадного начала), а не внешнее господство. Это подтверждается заметкой пользователя и сегментами 56 (Beyond Good and Evil) и 203 (Human, All Too Human).",
            "supporting_locators": [
                "твоя заметка 2024-11-03",
                "zarathustra-001 segmentIndex 87",
                "beyond-good-evil-042 segmentIndex 56",
                "human-all-too-human-019 segmentIndex 203 (из предыдущих знаний в этом эксперименте)",
            ],
            "depth_used": args.get("depth", "deep"),
        }

    if name == "open_passage":
        return {
            "status": "prepared",
            "content_item_id": args.get("content_item_id"),
            "locator": args.get("locator"),
            "message": "Отрывок готов к открытию с сохранением контекста разговора.",
        }

    return {"error": f"unknown tool {name}"}


# =============================================================================
# The actual experiment
# =============================================================================

def run_experiment():
    print("=" * 72)
    print("NATIVE OLLAMA EXPERIMENT — full conversational tool loop")
    print(f"Model: {MODEL}")
    print("Using raw /api/chat (no OpenAI client, no /v1 compat layer)")
    print("=" * 72)

    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"""Для этого запроса на синтез: чанки — это сырой текст из книг. Чтобы правильно синтезировать идеи из заметки и нескольких чанков, используй инструмент synthesize_across_books. В любом случае, в финальном ответе сделай глубокий синтез, начиная с личного контекста, используя все чанки с точными цитатами и segmentIndex. Не игнорируй чанки.

Личный контекст пользователя (высший приоритет):
{PERSONAL_CONTEXT}

Контекст из библиотеки (чанки):
{json.dumps(CHUNKS, ensure_ascii=False, indent=2)}

Запрос: {USER_QUERY}""",
        },
    ]

    print("\n--- Turn 1 (expect tool call) ---")
    t0 = time.time()
    resp1 = native_chat(messages, tools=TOOLS, stream=False, max_tokens=MAX_TOKENS_TOOL_TURN)
    dt1 = time.time() - t0
    msg1 = resp1["message"]
    messages.append({"role": "assistant", "content": msg1.get("content"), "tool_calls": msg1.get("tool_calls")})

    tool_calls = msg1.get("tool_calls") or []
    print(f"Time: {dt1:.1f}s | tool_calls: {len(tool_calls)}")

    if tool_calls:
        print("Model decided to call tools:")
        for tc in tool_calls:
            fn = tc.get("function", {})
            print(f"  • {fn.get('name')}: {str(fn.get('arguments', ''))[:120]}...")

        # Execute tools (in real life this would call retrieval_service etc.)
        for tc in tool_calls:
            result = execute_tool(tc)
            messages.append({
                "role": "tool",
                "tool_call_id": tc.get("id", "call_0"),
                "content": json.dumps(result, ensure_ascii=False),
            })
            print(f"  [Tool executed] {tc['function']['name']}")

    print("\n--- Turn 2 (final answer, streaming) ---")
    t1 = time.time()

    # Live streaming for the final answer — this is the UX the user liked in direct chat.
    # Chunks are printed as soon as they arrive from native /api/chat.
    final_resp = native_chat(
        messages, tools=None, stream=True, max_tokens=MAX_TOKENS_FINAL, live_print=True
    )
    dt2 = time.time() - t1

    final_content = final_resp["message"].get("content", "")
    print(f"\n[Full streaming turn completed in {dt2:.1f}s]")

    print("\n--- Trace ---")
    print(f"Total turns: 2")
    print(f"First turn used tools: {bool(tool_calls)}")
    print(f"Personal context was injected at the very top of the user message.")
    print("This pattern (native chat + tool loop + streaming final) is what we should port to conversational/.")


if __name__ == "__main__":
    run_experiment()
