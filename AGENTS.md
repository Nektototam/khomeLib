# Aristotle (khomeLib) Agent Instructions

Project-specific instructions for **Aristotle (`khomeLib`)**. Shared ecosystem rules (architecture, PowerShell/UTF-8, SemVer versioning, LLM usage reporting, git workflow) live in the `personal-ecosystem` plugin (`rules/AGENTS.md` / `~/.grok/rules/personal-ecosystem.md`).

## Role & Stack

- **App slug:** `app_name = "aristotle"` — local NAS-backed library (~1 TB) and conversational reader.
- **Deploy:** Docker/Podman Compose + Caddy on local Linux server (`192.168.1.112`), exposed externally via the NAS `cloudflared` tunnel.
- **Backend (`backend/`):** FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL 18 (`pgvector`) + Redis 7.4 + Dramatiq worker (`app/worker.py`).
- **Frontend (`frontend/`):** Next.js 16 + React 19 + TypeScript + Tailwind CSS + Radix / shadcn UI.

## Project Invariants & Integrations

- **Books storage:** mounted read-only at `/library` inside `backend` and `worker` (never write to `/library`).
- **Embeddings:** `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` must remain `64` for revision `20260404_0007` unless the pgvector migration and ORM model are updated together.
- **LLM usage reporting:** optional `KHOMELIB_PASPARTO_BASE_URL` and `KHOMELIB_PASPARTO_API_KEY` (in `.env` and `setup/.env`, gitignored). Fail-soft reporter in `backend/app/services/llm_usage_reporter.py` is wired into `backend/app/services/conversational/llm_client.py` (non-stream + stream), `backend/app/services/ai.py` (`legacy_chat`), and `backend/app/services/tts/tts_service.py` (`tts_chapter_synthesis`, with `cost_is_authoritative=True`).
- **Versioning:** canonical `version.json` managed by `scripts/versioning/manage_version.py` (`task version:show|check|set|bump`, `task release:check`). All container images use pinned tags (no `:latest`).
- **Project skills:** domain-specific skills live in `.grok/skills/` and `.agents/skills/`.

## Commands (`Taskfile.yml`)

```text
task quality           # Backend lint/test + frontend typecheck/lint/test
task backend:test      # pytest
task backend:lint      # ruff check .
task frontend:typecheck # TypeScript check
task frontend:lint     # ESLint strict gate
task frontend:test     # Vitest
task version:check     # Validate all version surfaces
task release:check     # version:check + quality + frontend:build
task setup:up          # Build & start product Compose stack + migrate
task setup:check       # Verify site, readiness, and OPDS
task deploy:env        # Create setup/.env.prod template for Ubuntu (192.168.1.112)
task deploy:prepare    # Validate env, build linux/amd64 images, bundle & push to ~/khomelib
task setup:export-images # Export khomelib-setup-{backend,frontend}:local tar
```

For prebuilt Ubuntu deploys without git/`task` on `192.168.1.112`, prepare everything from this dev host with `task deploy:env` (first time, fill `setup/.env.prod`) and `task deploy:prepare`, then run `sh setup/scripts/deploy-prebuilt.sh ./khomelib-images.tar` in `~/khomelib` on the server.
