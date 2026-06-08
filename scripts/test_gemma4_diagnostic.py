#!/usr/bin/env python3
"""
Minimal diagnostic for Gemma 4 e4b via LM Studio.

Run this FIRST to check if basic generation works at all.

Steps on your side:
1. In LM Studio: model google/gemma-4-e4b loaded.
2. Developer tab → Local Server → Start Server (port 1234).
3. In the model card settings (the little gear), make sure "Chat template" is set to the official Gemma one (not "raw" or "none").
4. Run: uv run --with openai python scripts/test_gemma4_diagnostic.py

If this produces readable Russian text → good, we can debug the full tool version.
If you still get <unused49> spam → the problem is in how LMS is serving this particular quant (try another quant or the 12b variant).
"""

from openai import OpenAI

client = OpenAI(base_url="http://localhost:1234/v1", api_key="lm-studio")

print("Testing basic generation with a tiny grounded prompt...")

try:
    resp = client.chat.completions.create(
        model="google/gemma-4-e4b",
        messages=[
            {"role": "system", "content": "Ты — точный помощник. Отвечай только по предоставленному контексту. Указывай источники."},
            {"role": "user", "content": "Кратко объясни, что такое Сверхчеловек по этим чанкам:\n\nЧанк 1 (Заратустра): Человек есть нечто, что должно превзойти себя.\n\nЧанк 2 (По ту сторону добра и зла): Не господство над другими, а господство над собой — вот путь."}
        ],
        temperature=0.2,
        max_tokens=300,
    )
    print("\n=== RESPONSE ===")
    print(resp.choices[0].message.content)
    print("\n=== SUCCESS ===")
except Exception as e:
    print(f"ERROR: {e}")
    print("Check that the Local Server is running and the model is loaded in server mode (not just the chat window).")