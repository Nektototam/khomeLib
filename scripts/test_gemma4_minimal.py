#!/usr/bin/env python3
"""
Ultra-minimal test for Gemma 4 e4b in LM Studio.
Run this first to see if the model can produce ANY readable text.

1. Make sure LM Studio Local Server is running (port 1234).
2. In LM Studio model settings for gemma-4-e4b, set "Chat template" to the official Gemma one.
3. uv run --with openai python scripts/test_gemma4_minimal.py
"""

from openai import OpenAI

client = OpenAI(base_url="http://localhost:1234/v1", api_key="lm-studio")

print("Minimal test: simple grounded question...")

try:
    resp = client.chat.completions.create(
        model="google/gemma-4-e4b",
        messages=[
            {"role": "system", "content": "You are a helpful assistant. Answer only based on the provided context."},
            {"role": "user", "content": "What is the Übermensch according to this: 'Man is something that shall be overcome.'"}
        ],
        temperature=0.2,
        max_tokens=200,
    )
    print("\n=== RESPONSE ===")
    content = resp.choices[0].message.content
    print(repr(content) if content else "(empty)")
    print("\n=== END ===")
except Exception as e:
    print(f"ERROR: {e}")
