#!/usr/bin/env python3
"""
Test gemma4:e4b-it-qat when Ollama runs on Windows and you are inside WSL.

Usage (in your WSL shell):
    export OLLAMA_HOST=http://host.docker.internal:11434
    python3 scripts/test_gemma_wsl.py
    # or with uv if you want isolated env:
    # uv run --with openai python scripts/test_gemma_wsl.py

This is a condensed version of the previous test_gemma4_ollama.py focused on
the things that matter for khomeLib / Аристотель:
- Personal context priority
- Grounded answers with exact locators (segmentIndex)
- Tool calling (synthesize_across_books + open_passage)
- Streaming / latency feel on the new hardware
"""
import json
import os
import subprocess
import time
import sys

try:
    from openai import OpenAI
except ImportError:
    print("openai package not found. Run: pip install openai   or   uv run --with openai python ...")
    sys.exit(1)

# Resolve base from OLLAMA_HOST (set this in your WSL shell)
def _get_ollama_base():
    env = os.environ.get("OLLAMA_HOST")
    if env:
        h = env.rstrip("/")
        print(f"[info] Using OLLAMA_HOST from env: {h}")
        return h + "/v1"

    candidates = []

    # Best attempts for WSL -> Windows Ollama
    candidates = []

    # 1. The gateway IP (vEthernet WSL) - what `ip route` usually gives
    try:
        gw = subprocess.check_output(
            ["sh", "-c", "ip route show default | awk '{print $3}' 2>/dev/null || true"],
            text=True, stderr=subprocess.DEVNULL
        ).strip()
        if gw:
            candidates.append(f"http://{gw}:11434")
    except Exception:
        pass

    # 2. The nameserver from resolv.conf (often the actual Windows host IP visible to WSL)
    try:
        ns = subprocess.check_output(
            ["sh", "-c", "cat /etc/resolv.conf 2>/dev/null | grep nameserver | awk '{print $2}' | head -1 || true"],
            text=True, stderr=subprocess.DEVNULL
        ).strip()
        if ns:
            candidates.append(f"http://{ns}:11434")
    except Exception:
        pass

    # 3. Docker Desktop magic name (if Docker Desktop is installed and running)
    candidates.append("http://host.docker.internal:11434")

    # 4. Common fallback WSL gateway ranges
    candidates.extend(["http://172.17.0.1:11434", "http://172.18.0.1:11434", "http://172.24.224.1:11434"])

    for cand in candidates:
        try:
            import urllib.request
            urllib.request.urlopen(cand + "/api/version", timeout=2).close()
            print(f"[info] Auto-detected reachable Ollama at {cand}")
            return cand + "/v1"
        except Exception:
            continue

    print("[info] Could not auto-detect, falling back to localhost")
    return "http://localhost:11434/v1"

BASE_URL = _get_ollama_base()
MODEL = os.environ.get("OLLAMA_MODEL", "gemma4:e4b-it-qat")

print("=" * 72)
print("WSL + Windows Ollama test")
print(f"Base: {BASE_URL}")
print(f"Model: {MODEL}")
print("=" * 72)

client = OpenAI(base_url=BASE_URL, api_key="ollama")

# --- Pre-flight ---
try:
    models = client.models.list()
    available = [m.id for m in models.data]
    print("Available models:", available)
    if MODEL not in available:
        print(f"WARNING: {MODEL} not listed. Make sure it is pulled on the Windows Ollama side.")
except Exception as e:
    print("ERROR: Cannot reach Ollama at", BASE_URL)
    print("  Ollama is reachable on Windows localhost, but not from WSL.")
    print("  Most common cause: Ollama on Windows is bound only to 127.0.0.1.")
    print("")
    print("  Fix on Windows (PowerShell):")
    print('    setx OLLAMA_HOST "0.0.0.0:11434"')
    print("    # then fully restart Ollama (close tray, kill ollama.exe, start again)")
    print("")
    print("  After restart, from WSL test the IP you got earlier:")
    print("    curl -v http://172.24.224.1:11434/api/version")
    print("")
    print("  Then either:")
    print("    export OLLAMA_HOST=http://172.24.224.1:11434")
    print("    python scripts/test_gemma_wsl.py")
    print("  or just run the script — it will try to auto-detect the gateway IP.")
    sys.exit(1)

# --- Test data (same scenario we used before) ---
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

USER_QUERY = "Ницше что имел в виду, сказав, что его понятие сверхчеловека не поняли? Сделай подборку и синтез по моей заметке и этим чанкам. Указывай точные segmentIndex."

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

messages = [
    {"role": "system", "content": "Ты — Аристотель, AI-компаньон личной библиотеки. Высший приоритет — личный контекст пользователя. Отвечай ТОЛЬКО на основе предоставленного контекста. Всегда указывай точные локаторы (например segmentIndex). Для глубокого анализа используй инструменты. Отвечай по-русски, точно, без воды."},
    {"role": "user", "content": f"""Личный контекст пользователя (высший приоритет):
{PERSONAL_CONTEXT}

Контекст из библиотеки:
{json.dumps(CHUNKS, ensure_ascii=False, indent=2)}

Запрос: {USER_QUERY}"""}
]

print("\n--- Turn 1 (with tools) ---")
t0 = time.time()
resp = client.chat.completions.create(
    model=MODEL,
    messages=messages,
    tools=TOOLS,
    tool_choice="auto",
    temperature=0.2,
    max_tokens=800,
)
dt1 = time.time() - t0
msg = resp.choices[0].message
print(f"Time: {dt1:.1f}s   finish_reason={getattr(resp.choices[0], 'finish_reason', None)}")

messages.append({"role": "assistant", "content": msg.content, "tool_calls": msg.tool_calls})

if msg.tool_calls:
    print("Tool calls made:")
    for tc in msg.tool_calls:
        print(f"  {tc.function.name}: {tc.function.arguments[:180]}...")
else:
    print("No tool calls on this turn.")
    if msg.content:
        print("Direct content (first 400 chars):")
        print(msg.content[:400])

print("\n--- Turn 2 (final response) ---")
t2 = time.time()
resp2 = client.chat.completions.create(
    model=MODEL,
    messages=messages,
    temperature=0.2,
    max_tokens=600,
)
dt2 = time.time() - t2
final = resp2.choices[0].message.content or ""
print(f"Time: {dt2:.1f}s")
print("\n=== FINAL RESPONSE ===")
print(final)
print("\n=== END ===")

print(f"\nTotal time for the two turns: {dt1 + dt2:.1f}s")
print("Paste the full output above when you report results.")
