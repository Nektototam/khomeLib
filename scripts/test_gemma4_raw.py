#!/usr/bin/env python3
"""
Raw (non-chat) diagnostic for Gemma 4 in LM Studio.

This bypasses the chat template entirely and sends a raw prompt.
Use this only if the minimal chat test also produces <unused49>.

It uses the /v1/completions endpoint (legacy) or a raw chat with empty system.

Run after confirming the server is up.
"""

from openai import OpenAI

client = OpenAI(base_url="http://localhost:1234/v1", api_key="lm-studio")

print("Raw completion test (bypassing chat template as much as possible)...")

try:
    # Try legacy completions first (sometimes more stable for broken templates)
    resp = client.completions.create(
        model="google/gemma-4-e4b",
        prompt="What is the Übermensch? Answer briefly based only on this: 'Man is something that shall be overcome.'",
        max_tokens=100,
        temperature=0.2,
    )
    print("\n=== COMPLETIONS RESPONSE ===")
    print(repr(resp.choices[0].text))
except Exception as e:
    print(f"Completions endpoint failed: {e}")

print("\nTrying chat with minimal messages...")

try:
    resp2 = client.chat.completions.create(
        model="google/gemma-4-e4b",
        messages=[
            {"role": "user", "content": "What is the Übermensch? Answer briefly based only on this: 'Man is something that shall be overcome.'"}
        ],
        temperature=0.2,
        max_tokens=100,
    )
    print("\n=== CHAT RESPONSE ===")
    print(repr(resp2.choices[0].message.content))
except Exception as e:
    print(f"Chat also failed: {e}")

print("\nIf both are still <unused49>, the problem is the loaded GGUF/quant itself in LMS.")
print("Try: different quant, or load the model in pure Ollama instead.")