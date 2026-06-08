#!/usr/bin/env python3
"""
Test Gemma 4 via Ollama (recommended for more reliable tool calling and consistent behavior).

Why Ollama instead of LMS for the API path:
- Better and more predictable chat template handling.
- More stable tool calling support across models.
- Easier to manage multiple models without the weird unloading issues you saw in LMS.
- The project already has native Ollama support in config (ai_chat_provider=ollama).

Prerequisites:
1. Install Ollama: https://ollama.com/download
2. Pull the model(s) you want:
   ollama pull gemma4:e4b          # lighter, ~7-10GB
   ollama pull gemma4:12b          # better balance (if your hardware allows)
   ollama pull gemma4:26b-a4b      # the one that currently "works" in your LMS GUI
3. Make sure Ollama is running (it starts automatically, or run `ollama serve`).
4. Run this script: uv run --with openai python scripts/test_gemma4_ollama.py

Default endpoint: http://localhost:11434/v1
"""

from openai import OpenAI
import json

# === Configuration for Ollama ===
BASE_URL = "http://localhost:11434/v1"
# Your currently pulled models (update as needed):
# MODEL = "gemma4:12b-it-qat"   # larger, more capable
MODEL = "gemma4:e4b-it-qat"     # the one you just pulled — test this
# MODEL = "gemma4:latest"       # ~8B lighter variant
# Older experiments:
# MODEL = "gemma4:e4b"
# MODEL = "gemma4:12b"

API_KEY = "ollama"            # dummy, Ollama ignores it

client = OpenAI(base_url=BASE_URL, api_key=API_KEY)

# Same system prompt and tools as the LMS version (from our 022 requirements)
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
- Отвечай по-русски, точно, с глубоким пониманием текста, без воды и общих фраз."""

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

# Same realistic test data
PERSONAL_CONTEXT = """Личный контекст пользователя (высший приоритет):
- Заметка (2024-11-03): "Сверхчеловек у Ницше — это не господин над другими, а человек, который преодолел в себе стадное начало. Очень близко к идее из 'Заратустры' про мост."
- Выделение в 'Так говорил Заратустра': "Человек есть нечто, что должно превзойти себя."
- История: В 2023 читал 'По ту сторону добра и зла', много пометок про переоценку ценностей.
- Сейчас в работе: 'Заратустра' (~40% прочитано)."""

CHUNKS = [
    {"book_id": "zarathustra-001", "title": "Так говорил Заратустра", "locator": {"segmentIndex": 87},
     "text": "Я учу вас о сверхчеловеке. Человек есть нечто, что должно превзойти себя..."},
    {"book_id": "zarathustra-001", "title": "Так говорил Заратустра", "locator": {"segmentIndex": 142},
     "text": "Сверхчеловек — это смысл земли..."},
    {"book_id": "beyond-good-evil-042", "title": "По ту сторону добра и зла", "locator": {"segmentIndex": 31},
     "text": "Сверхчеловек — это тот, кто создаёт новые таблицы ценностей, преодолевая старые, стадные."},
    {"book_id": "beyond-good-evil-042", "title": "По ту сторону добра и зла", "locator": {"segmentIndex": 56},
     "text": "Не господство над другими, а господство над собой — вот путь."},
    {"book_id": "human-all-too-human-019", "title": "Человеческое, слишком человеческое", "locator": {"segmentIndex": 203},
     "text": "Идеал сверхчеловека часто понимают превратно — как право сильного, тогда как Ницше имел в виду внутреннюю работу над собой."}
]

USER_QUERY = "Ницше что имел в виду, сказав, что его понятие сверхчеловека не поняли? Обсудим? Я уже где-то встречал похожие мысли — сделай подборку и синтез."

def execute_tool(tool_call):
    name = tool_call.function.name
    args = json.loads(tool_call.function.arguments or "{}")
    if name == "synthesize_across_books":
        return {"synthesis": "Согласно контексту: Сверхчеловек — это внутренняя работа над собой и преодоление стадного начала, а не внешнее господство. Подтверждается всеми предоставленными чанками и твоей заметкой.", "supporting_locators": ["segmentIndex 56", "segmentIndex 203", "твоя заметка 2024-11-03"]}
    if name == "open_passage":
        return {"status": "prepared", "message": "Можно открыть отрывок с сохранением контекста разговора."}
    return {"error": "unknown tool"}

def main():
    print("=" * 72)
    print("OLLAMA TEST — Gemma 4 tool-calling loop (same scenario as LMS version)")
    print(f"Model: {MODEL}")
    print("=" * 72)

    try:
        models = client.models.list()
        available = [m.id for m in models.data]
        print(f"Available models: {available}")
        if MODEL not in available:
            print(f"\nWARNING: '{MODEL}' not found. Pull it first with: ollama pull {MODEL}")
            return
    except Exception as e:
        print(f"Cannot reach Ollama at {BASE_URL}: {e}")
        print("Make sure Ollama is running (`ollama serve` or the desktop app).")
        return

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": f"""Личный контекст пользователя (высший приоритет):
{PERSONAL_CONTEXT}

Контекст из библиотеки:
{json.dumps(CHUNKS, ensure_ascii=False, indent=2)}

Запрос: {USER_QUERY}"""}
    ]

    print("\n--- Turn 1 ---")
    print("Calling model (first turn with tools can be slow on local hardware)...")

    resp = client.chat.completions.create(
        model=MODEL,
        messages=messages,
        tools=TOOLS,
        tool_choice="auto",
        temperature=0.2,
        max_tokens=1800,
    )
    msg = resp.choices[0].message
    messages.append({"role": "assistant", "content": msg.content, "tool_calls": msg.tool_calls})

    if msg.tool_calls:
        print("Model called tools:")
        for tc in msg.tool_calls:
            print(f"  {tc.function.name}: {tc.function.arguments[:120]}...")
        for tc in msg.tool_calls:
            result = execute_tool(tc)
            messages.append({"role": "tool", "tool_call_id": tc.id, "content": json.dumps(result, ensure_ascii=False)})
            print(f"  Tool result fed back.")
    else:
        print("No tool calls on first turn.")

    print("\n--- Turn 2 ---")
    print("Calling model for final response...")
    resp2 = client.chat.completions.create(
        model=MODEL,
        messages=messages,
        temperature=0.2,
        max_tokens=1200,
    )
    print("\n=== FINAL RESPONSE ===")
    print(resp2.choices[0].message.content)

    print("\n=== Raw final message ===")
    print(json.dumps(resp2.choices[0].message.model_dump(), ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()