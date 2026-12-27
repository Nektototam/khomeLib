# Aristotle Development Guidelines

Compact agent profile. Canonical rules, architecture, and workflow live in root [AGENTS.md](../../AGENTS.md).

## Active Stack
- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2, Alembic, Pydantic Settings, `psycopg3`, `pgvector/pgvector:pg18`, Redis 7.4 (SQLite override for backend tests).
- **Frontend:** Node.js 26, Next.js 16 (App Router), React 19, TypeScript 6, Vitest, Testing Library.
- **Versioning:** root `version.json` managed via `scripts/versioning/manage_version.py` (`task version:check`, `task release:check`).
- **AI & Telemetry:** `template` default + `gemini` (`KHOMELIB_GEMINI_API_KEY`) / `openai_compatible`; TTS (`tts_service.py`); fail-soft reporting to Pasparto (`POST /api/v1/ai-usage/ingest`).

## Project Structure

```text
backend/
frontend/
infra/
scripts/
docs/
```

## Commands

```bash
task quality         # Full backend + frontend lint, typecheck, and tests
task version:check   # Validate canonical version.json and all surfaces
task release:check   # Release readiness checks
```

## Code Style

Follow root [AGENTS.md](../../AGENTS.md) and `.github/copilot-instructions.md`. Never log secrets, tokens, cookies, excerpts, or raw book text.
