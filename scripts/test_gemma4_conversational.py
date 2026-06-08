#!/usr/bin/env python3
"""
Full tool-calling loop test for Gemma 4 (google/gemma-4-e4b) via LM Studio.

Tests the model's ability to act as the project's conversational companion (spec 022):

- Prioritizes personal context (notes, highlights, reading history) — Level 0 highest.
- Uses long context with book chunks (simulating coarse + on-demand retrieval for unread books).
- Agentic tool calling with our exact schemas (retrieve_chunks, synthesize_across_books, open_passage).
- Grounded responses (only on provided context + accurate locators/segmentIndex).
- Retrieval-time synthesis as default (cheap in-prompt synthesis).
- Produces suggested actions with preserved conversation_context for reader handoff.
- Deep literary/philosophical reasoning in Russian.

Run on your machine:
1. In LM Studio: Load "google/gemma-4-e4b", go to Developer/Local Server tab → Start Server (default http://localhost:1234/v1).
2. uv run --with openai python scripts/test_gemma4_conversational.py

Or: python -m pip install openai && python scripts/test_gemma4_conversational.py

The script will run a full multi-turn tool loop until the model gives a final content response.
"""

import json
import time
from openai import OpenAI

# === Configuration (match your LM Studio) ===
BASE_URL = "http://localhost:1234/v1"
MODEL = "google/gemma-4-e4b"
API_KEY = "lm-studio"  # dummy for local

client = OpenAI(base_url=BASE_URL, api_key=API_KEY, timeout=300)  # generous timeout for slow local inference

# === Project system prompt (adapted from ai.py + 022 vision) ===
SYSTEM_PROMPT = """Ты — Аристотель, AI-компаньон, чья база знаний — личная библиотека пользователя.

Строгие правила:
- Высший приоритет — личный контекст пользователя (заметки, выделения, история чтения, предыдущие разговоры). 
  Всегда начинай с него.
- Отвечай ТОЛЬКО на основе предоставленного контекста (личные артефакты + чанки из книг). 
  Не придумывай факты, не используй внешние знания.
- Для глубокого анализа или кросс-книжного синтеза используй инструменты.
- Всегда указывай точные источники с локаторами (например segmentIndex).
- Если уместно — предлагай structured suggested actions, особенно open_passage с сохранением conversation_context.
- Retrieval-time synthesis (синтез идей прямо в ответе над релевантными чанками) — предпочтительный дешёвый дефолт.
- Отвечай по-русски, точно, с глубоким пониманием текста, без воды и общих фраз.

Твоя цель — естественный разговор, в котором библиотека чувствует себя живым, точным собеседником, который помнит личный опыт пользователя."""

# === Tool schemas exactly as planned for conversational core (022) ===
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "retrieve_chunks",
            "description": "Получить точные чанки текста из указанных книг по семантическому запросу. Используй для on-demand глубокого погружения (включая непрочитанные книги).",
            "parameters": {
                "type": "object",
                "properties": {
                    "book_ids": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Список content_item_id книг"
                    },
                    "query": {
                        "type": "string",
                        "description": "Что именно искать в чанках"
                    },
                    "limit": {"type": "integer", "default": 8}
                },
                "required": ["book_ids", "query"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "synthesize_across_books",
            "description": "Синтезировать идеи, темы или аргументы по центральной мысли из нескольких книг. Используй для кросс-книжного анализа (retrieval-time synthesis по умолчанию).",
            "parameters": {
                "type": "object",
                "properties": {
                    "central_idea": {"type": "string"},
                    "candidate_book_ids": {
                        "type": "array",
                        "items": {"type": "string"},
                        "nullable": True
                    },
                    "depth": {
                        "type": "string",
                        "enum": ["light", "medium", "deep"],
                        "default": "light"
                    }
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
                    "text_snippet": {"type": "string"},
                    "reason": {"type": "string"},
                    "conversation_context": {"type": "string"}
                },
                "required": ["content_item_id", "locator", "reason"]
            }
        }
    }
]

# === Test data: realistic personal context + chunks (as if from retrieval_service) ===
PERSONAL_CONTEXT = """Личный контекст пользователя (высший приоритет):
- Заметка (2024-11-03): "Сверхчеловек у Ницше — это не господин над другими, а человек, который преодолел в себе стадное начало. Очень близко к идее из 'Заратустры' про мост."
- Выделение в 'Так говорил Заратустра': "Человек есть нечто, что должно превзойти себя."
- История: В 2023 читал 'По ту сторону добра и зла', много пометок про переоценку ценностей и внутреннюю работу.
- Сейчас в работе: 'Заратустра' (~40% прочитано)."""

CHUNKS = [
    {"book_id": "zarathustra-001", "title": "Так говорил Заратустра", "locator": {"segmentIndex": 87},
     "text": "Я учу вас о сверхчеловеке. Человек есть нечто, что должно превзойти себя. Что сделали вы, чтобы превзойти его?"},
    {"book_id": "zarathustra-001", "title": "Так говорил Заратустра", "locator": {"segmentIndex": 142},
     "text": "Сверхчеловек — это смысл земли. Пусть же ваша воля говорит: да будет сверхчеловек смыслом земли!"},
    {"book_id": "beyond-good-evil-042", "title": "По ту сторону добра и зла", "locator": {"segmentIndex": 31},
     "text": "Сверхчеловек — это тот, кто создаёт новые таблицы ценностей, преодолевая старые, стадные."},
    {"book_id": "beyond-good-evil-042", "title": "По ту сторону добра и зла", "locator": {"segmentIndex": 56},
     "text": "Не господство над другими, а господство над собой — вот путь."},
    {"book_id": "human-all-too-human-019", "title": "Человеческое, слишком человеческое", "locator": {"segmentIndex": 203},
     "text": "Идеал сверхчеловека часто понимают превратно — как право сильного, тогда как Ницше имел в виду внутреннюю работу над собой."}
]

USER_QUERY = "Ницше что имел в виду, сказав, что его понятие сверхчеловека не поняли? Обсудим? Я уже где-то встречал похожие мысли — сделай подборку и синтез."

def execute_tool(tool_call):
    """Mock tool execution — returns grounded data the model can use for final synthesis.
    In real system this would call actual retrieval_service / memory_service.
    """
    name = tool_call.function.name
    args = json.loads(tool_call.function.arguments or "{}")

    if name == "synthesize_across_books":
        # Simulate retrieval-time synthesis result based on the provided context
        return {
            "synthesis": "Согласно предоставленному контексту, понятие Сверхчеловека часто понимается как внешнее превосходство или господство над другими (это и есть распространённое непонимание). На деле (по чанкам и заметкам пользователя) это внутренняя работа: преодоление в себе стадного, создание собственных ценностей, самопревосхождение. Прямо подтверждается личной заметкой пользователя и сегментами 56 (Beyond Good and Evil) и 203 (Human, All Too Human).",
            "supporting_locators": [
                {"book_id": "beyond-good-evil-042", "locator": {"segmentIndex": 56}},
                {"book_id": "human-all-too-human-019", "locator": {"segmentIndex": 203}},
                {"user_note": "2024-11-03"}
            ],
            "personal_context_used": True
        }

    elif name == "retrieve_chunks":
        # In real use would return more on-demand chunks
        return [
            {"book_id": "zarathustra-001", "locator": {"segmentIndex": 87}, "text": "Я учу вас о сверхчеловеке..."},
            {"book_id": "beyond-good-evil-042", "locator": {"segmentIndex": 56}, "text": "Не господство над другими..."}
        ]

    elif name == "open_passage":
        return {
            "status": "action_prepared",
            "message": "Предложено открыть отрывок. conversation_context будет сохранён для возврата из ридера."
        }

    return {"error": "unknown tool"}

def run_full_tool_loop():
    print("=" * 72)
    print("FULL TOOL-CALLING LOOP TEST — Gemma 4 (google/gemma-4-e4b) + LM Studio")
    print("Testing full agentic cycle for conversational companion (spec 022)")
    print("=" * 72)

    # --- Pre-flight checks and guidance ---
    print("\n[PRE-FLIGHT] Checking LM Studio server...")
    try:
        models = client.models.list()
        available = [m.id for m in models.data]
        print(f"  Server is reachable. Available models: {available}")
        if MODEL not in available:
            print(f"  WARNING: '{MODEL}' not in the list above. You may need to use the exact name shown here.")
    except Exception as e:
        print(f"  ERROR: Cannot reach LM Studio at {BASE_URL}")
        print("  >>> ACTION REQUIRED: In LM Studio go to the 'Developer' tab (or 'Local Server'), click 'Start Server'.")
        print("  >>> Then re-run this script. The console chat alone is not enough — the OpenAI-compatible server must be running.")
        return

    print("\n[INFO] This is a complex prompt (personal context + multiple chunks + tool schemas).")
    print("       Gemma 4 e4b is doing heavy internal reasoning + tool planning.")
    print("       Expect 60–180+ seconds (or more on CPU) for the FIRST turn. Subsequent turns are faster.")
    print("       You will see progress messages. Do not cancel immediately.\n")

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": f"""Личный контекст пользователя (высший приоритет):
{PERSONAL_CONTEXT}

Контекст из библиотеки (чанки из coarse + on-demand retrieval):
{json.dumps(CHUNKS, ensure_ascii=False, indent=2)}

Запрос пользователя: {USER_QUERY}"""}
    ]

    max_turns = 5   # reduced to avoid very long runs
    turn = 0

    while turn < max_turns:
        turn += 1
        print(f"\n--- Turn {turn} ---")
        print("Calling model (this can take a long time on e4b — watch the LM Studio GPU/CPU usage)...")

        try:
            resp = client.chat.completions.create(
                model=MODEL,
                messages=messages,
                tools=TOOLS,
                tool_choice="auto",
                temperature=0.2,
                max_tokens=1800,
            )
        except Exception as e:
            print(f"API error: {e}")
            print("Убедись, что Local Server запущен и модель загружена в нём.")
            return

        msg = resp.choices[0].message
        # Append assistant message safely
        messages.append({
            "role": "assistant",
            "content": msg.content,
            "tool_calls": msg.tool_calls
        })

        if msg.tool_calls:
            print("Model requested tool calls:")
            for tc in msg.tool_calls:
                print(f"  • {tc.function.name}  args={tc.function.arguments[:150]}...")

            # Execute tools (mocked but realistic for our retrieval)
            for tc in msg.tool_calls:
                result = execute_tool(tc)
                tool_message = {
                    "role": "tool",
                    "tool_call_id": tc.id,
                    "content": json.dumps(result, ensure_ascii=False)
                }
                messages.append(tool_message)
                print(f"  [Tool executed] result fed back (first 120 chars): {str(result)[:120]}...")

        else:
            # Final response with content
            print("\n=== FINAL MODEL RESPONSE (no more tool calls) ===")
            content = msg.content or "(no text content — check reasoning_content in raw if available)"
            print(content)

            # Optional follow-up for suggested actions (common in our use-case)
            if "open_passage" not in (content or "").lower():
                print("\n--- Follow-up turn: requesting explicit suggested actions ---")
                messages.append({
                    "role": "user",
                    "content": "Теперь явно предложи structured suggested actions в формате open_passage с точными локаторами и сохранённым conversation_context."
                })
                final_resp = client.chat.completions.create(
                    model=MODEL,
                    messages=messages,
                    temperature=0.2,
                    max_tokens=800,
                )
                print(final_resp.choices[0].message.content)

            print("\n=== END OF FULL TOOL LOOP ===")
            print("Raw final assistant message (for your analysis):")
            print(json.dumps(msg.model_dump() if hasattr(msg, "model_dump") else {"content": msg.content, "tool_calls": msg.tool_calls}, ensure_ascii=False, indent=2))
            break

    print("\nTest completed. Paste the full console output here so we can analyze how well the model handles our requirements (personal priority, tool reliability, grounded synthesis, action format, etc.).")

if __name__ == "__main__":
    run_full_tool_loop()
