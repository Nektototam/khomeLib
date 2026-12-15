---
description: 'Use when editing khomeLib AI runtime, semantic retrieval, embeddings, rerank, SQLAlchemy/Pydantic model contracts, or model-related docs/tests.'
applyTo: 'backend/app/core/config.py,backend/app/services/ai.py,backend/app/services/semantic.py,backend/app/models/**/*.py,backend/app/schemas/**/*.py,backend/tests/test_ai_api.py,backend/tests/test_semantic_api.py,backend/README.md,docs/**/*.md,version.json,.env.example'
---

# Model Runtime Instructions

These rules optimize work on project “models”: ORM models, Pydantic schemas/settings, and AI runtime model providers.

## Model taxonomy

- **ORM models** live in `backend/app/models/` and map persisted database state. Schema changes normally require Alembic migrations and tests.
- **Pydantic schemas/settings** live in `backend/app/schemas/` and `backend/app/core/config.py`. Public API changes require tests and docs updates.
- **AI runtime models** are configured through `Settings` in `backend/app/core/config.py` and used by `backend/app/services/ai.py` and `backend/app/services/semantic.py`.

## AI runtime contract

- Treat provider/model/backend/dimensions as an explicit runtime contract, not an incidental setting.
- Keep the no-secret default usable for tests and smoke runs: `KHOMELIB_AI_CHAT_PROVIDER=template`, `KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER=local-hash`.
- Cloud profile (primary): direct Gemini (`KHOMELIB_AI_CHAT_PROVIDER=gemini`) via `google-genai` SDK with `KHOMELIB_GEMINI_API_KEY` supplied locally (paid tier recommended for personal library privacy) and optional two-tier `KHOMELIB_AI_CHAT_MODEL_FAST` / `KHOMELIB_AI_CHAT_MODEL_STRONG` routing.
- Fallback chat profile: `KHOMELIB_AI_CHAT_PROVIDER=openai_compatible` with `KHOMELIB_OPENAI_COMPATIBLE_BASE_URL` and optional `KHOMELIB_OPENAI_COMPATIBLE_API_KEY`.
- Semantic embeddings/rerank remain separately configured (`local-hash`, `ollama`, `nekto` for embeddings; `none`, `openrouter` for rerank).
- `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` is fixed at `64` for revision `20260404_0007`; changing it requires ORM/migration updates and a reindex/backfill plan.
- AI provider failures must degrade gracefully to deterministic/template/local fallback paths.

## Security and privacy

- Never commit real API keys, model provider tokens, cookies, or credentials.
- Do not log raw book text, user excerpts, prompts containing private content, request bodies, or provider authorization headers.
- Keep OpenRouter attribution headers optional and configurable through env.

## Tests to prefer

From `backend/`, use focused tests for model-runtime work:

- `uv run pytest tests/test_ai_api.py tests/test_semantic_api.py`
- Add `tests/test_versioning.py` when changing release-sensitive runtime contract surfaces.
- Add `uv run ruff check app tests` when touching Python implementation.

From the repository root, run `task version:check` after changing documented model/runtime surfaces.