#!/usr/bin/env python3
"""
Quick test of the same conversational scenario via OpenRouter.

Uses the exact same tool schemas and test data as experiment_native_ollama.py.

Run (bash/zsh):
    export OPENROUTER_API_KEY=sk-or-...
    uv run --with openai python scripts/experiment_openrouter.py

Run (PowerShell):
    $env:OPENROUTER_API_KEY = "sk-or-..."
    uv run --with openai python scripts/experiment_openrouter.py

Or set the model via --model (see bottom of file).

Note: This script uses the OpenAI-compatible interface (required for OpenRouter). It does NOT use native Ollama API. For native Ollama testing use experiment_native_ollama.py.
"""

import argparse
import json
import os
from openai import OpenAI

# === Same test data as the native script ===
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

# === WINNING BASELINE PROMPT (locked for DeepSeek V4 Flash as of current experiments) ===
# This version produced the best observed results:
# - Reliable tool calling on synthesis queries (prefer synthesize_across_books first)
# - Strong respect for personal context priority (always start with user's notes)
# - Good grounded synthesis with exact segmentIndex citations
# - Clean final response (no raw tool syntax pollution)
# - Reasonable suggested actions
#
# When porting to real conversational client:
# - Treat this as the current baseline prompt.
# - Keep few-shot minimal but clear on the expected flow (tool → result → final with personal first + citations + actions).
# - Update only when a new model clearly and consistently outperforms on the diagnostic script.
# - Model-specific tweaks should live outside the core prompt when possible.

# WINNING BASELINE PROMPT (for deepseek/deepseek-v4-flash via OpenRouter)
# This is the current best-performing prompt from experiments.
# - Reliable tool calling for synthesis queries
# - Strong personal context priority
# - Good grounded synthesis with exact citations
# - Clean final response (no raw tool syntax)
# - Works with the required "in any case do synthesis" fallback
#
# When porting to production:
# - Use this as starting point for the conversational client.
# - Keep few-shot minimal.
# - For new models, re-test with the experiment script and adjust only as needed.
# - Prefer "should use tool" language over "must".
# - Always include "chunks are raw" guidance for synthesis.

SYSTEM_PROMPT = """Ты — Аристотель, AI-компаньон личной библиотеки пользователя.

Ты можешь использовать инструменты, чтобы сначала собрать информацию, а потом дать качественный финальный ответ.

Правила использования инструментов:
- Если запрос касается сравнения идей, синтеза по теме, подбора мыслей из нескольких источников — в первую очередь вызывай инструмент `synthesize_across_books`.
- Инструмент `open_passage` используй, когда хочешь предложить пользователю открыть конкретный отрывок для дальнейшего чтения (обычно после синтеза).
- Высший приоритет всегда отдавай личному контексту пользователя (заметки, выделения, история чтения). Начинай мышление и ответ с него.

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
- Если запрос про синтез, сравнение идей или подборку — первым делом вызывай synthesize_across_books.
- В финальном ответе никогда не пиши сырой tool-синтаксис и не используй [open_passage(...)]. Описывай действия нормальным текстом.
- Всегда начинай ответ с личного контекста.
- Используй точные segmentIndex.
"""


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
            "description": "Предложить открыть конкретный отрывок в ридере. Обязательно передавай conversation_context для бесшовного возврата.",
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

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="anthropic/claude-3.5-sonnet", help="OpenRouter model id")
    args = parser.parse_args()

    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        print("ERROR: Set OPENROUTER_API_KEY environment variable")
        return

    client = OpenAI(
        base_url="https://openrouter.ai/api/v1",
        api_key=api_key,
    )

    print("=" * 72)
    print("OPENROUTER TEST — same scenario as native Ollama experiment")
    print(f"Model: {args.model}")
    print("=" * 72)

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"""Личный контекст пользователя (высший приоритет):
{PERSONAL_CONTEXT}

Контекст из библиотеки (чанки):
{json.dumps(CHUNKS, ensure_ascii=False, indent=2)}

Запрос: {USER_QUERY}""",
        },
    ]

    print("\n--- Turn 1 (with tools) ---")
    resp = client.chat.completions.create(
        model=args.model,
        messages=messages,
        tools=TOOLS,
        tool_choice="auto",
        temperature=0.2,
        max_tokens=800,
    )

    msg = resp.choices[0].message
    messages.append({"role": "assistant", "content": msg.content, "tool_calls": msg.tool_calls})

    if msg.tool_calls:
        print("Model called tools:")
        for tc in msg.tool_calls:
            print(f"  {tc.function.name}: {tc.function.arguments[:120]}...")

        # Mock tool execution (same as native script)
        for tc in msg.tool_calls:
            if tc.function.name == "synthesize_across_books":
                result = {
                    "synthesis": "Согласно контексту и заметке: Сверхчеловек — это внутренняя работа над собой (преодоление стадного начала), а не внешнее господство. Подтверждается заметкой и сегментами 56 + 203.",
                    "supporting_locators": ["твоя заметка 2024-11-03", "beyond-good-evil-042 segmentIndex 56", "human-all-too-human-019 segmentIndex 203"],
                }
            else:
                result = {"status": "prepared", "message": "Action prepared."}
            messages.append({"role": "tool", "tool_call_id": tc.id, "content": json.dumps(result, ensure_ascii=False)})
    else:
        print("No tool calls on first turn.")

    print("\n--- Turn 2 (final) ---")
    resp2 = client.chat.completions.create(
        model=args.model,
        messages=messages,
        temperature=0.2,
        max_tokens=1200,
    )

    print("\n=== FINAL RESPONSE ===\n")
    print(resp2.choices[0].message.content)
    print("\n=== END ===")

if __name__ == "__main__":
    main()
