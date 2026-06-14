# Quickstart: Conversational Core (spec 022)

Dev flow for running the AI companion chat locally.

---

## Prerequisites

| Component | Version / Notes |
|:---|:---|
| Python | 3.12+ |
| Node.js | 20 LTS+ |
| PostgreSQL | 15+ with `pgvector` extension |
| Ollama | Latest — provides the local LLM backend |

## 1. Backend

```bash
cd backend

# Install dependencies (use your virtualenv)
pip install -e ".[dev]"

# Ensure the database is up-to-date (creates conversations + embeddings tables)
alembic upgrade head

# Start the API server
uvicorn app.main:app --reload --port 8000
```

### LLM configuration

The conversational chat works with three providers (set via `KHOMELIB_AI_CHAT_PROVIDER`):

| Provider | Env vars |
|:---|:---|
| `ollama` (default) | `KHOMELIB_OLLAMA_BASE_URL` (default `http://localhost:11434`) · `KHOMELIB_AI_CHAT_MODEL` (e.g. `qwen3:8b`) |
| `openrouter` | `KHOMELIB_OPENROUTER_BASE_URL` · `KHOMELIB_OPENROUTER_API_KEY` · `KHOMELIB_AI_CHAT_MODEL` |
| `template` | No external model — returns a deterministic template response. Good for UI development. |

### Verify the endpoint

```bash
# After logging in (grab a session cookie), test the primary chat:
curl -X POST http://localhost:8000/api/v1/ai/chat \
  -H "Content-Type: application/json" \
  -H "Cookie: session=<your-session-cookie>" \
  -d '{"message": "Что у меня есть про стоицизм?"}'
```

Expected: a JSON response with `conversation_id`, `assistant_response`, `sources`, and `suggested_actions`.

## 2. Frontend

```bash
cd frontend

npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — the **root route is the chat**. The sidebar provides thread history, secondary navigation (Catalog, Reader, Personal search), and `Ctrl+K` opens the command palette.

## 3. Key surfaces

| Surface | Route | Purpose |
|:---|:---|:---|
| **Chat** (primary) | `/` | Conversational companion — the main interface |
| Catalog | `/catalog` | Faceted book search (secondary, also reachable via `Ctrl+K`) |
| Reader | `/items/[id]/read` | Book reader with «Discuss with Aristotle» link back to chat |
| Personal search | `/me/search` | Search within the user's own library |

## 4. Running tests

```bash
# Backend (SQLite, fast)
cd backend && pytest -x -q

# Frontend (vitest)
cd frontend && npm test
```

For native pgvector semantic recall tests on PostgreSQL:

```bash
KHOMELIB_RUN_PG_SMOKE_TESTS=1 KHOMELIB_PG_TEST_DATABASE_URL=postgresql://... pytest -m pg_integration
```

## 5. Architecture at a glance

```
User ──▶ /chat (frontend) ──▶ POST /ai/chat ──▶ ChatService
                                                    │
                                 ┌──────────────────┼──────────────────┐
                                 ▼                  ▼                  ▼
                          MemoryService    RetrievalService      LlmClient
                          (L0 personal)    (L0→L1→L2 hierarchy)  (tool loop)
                                 │                  │                  │
                                 ▼                  ▼                  ▼
                           PostgreSQL         pgvector / NAS      Ollama / OpenRouter
                        (conversations,     (embeddings,          (planning → execute
                         turns, embeds)      on-demand cache)      → final answer)
```

See [spec.md](spec.md), [plan.md](plan.md), and [data-model.md](data-model.md) for design decisions.
