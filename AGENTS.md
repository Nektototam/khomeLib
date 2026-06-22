# Agent Instructions for Аристотель (khomeLib)

<!-- bd-doctor-divergence: ok -->

This file is the primary onboarding source for AI coding agents. The project language for documentation, comments, and handoff notes is **Russian**; technical identifiers, commands, and code remain in English. Always prefer the pragmatic tiered process described in `docs/process.md` and the project constitution in `.specify/memory/constitution.md`.

## Project Overview

`khomeLib` is the repository codename; the product name is **Аристотель**. It is a local-first, AI-oriented book and document library system designed to run on top of a NAS or other attached storage roots (Flibusta-style and other catalogs).

Core goals:

- Index books and documents from multiple attachable `storage roots` (NAS, local folders, external drives).
- Provide a modern web UI for metadata-only catalog search, reading, and personal work with text.
- Support basic authentication, personalization, and a simple role model where the admin is a user with a role flag.
- Provide an OPDS feed for external readers.
- Add an AI companion layer: retrieval/semantic tools beyond catalog fallback, questions to a specific book, explanation of difficult passages, and cross-book synthesis.

Current status (branch `022-conversational-core`): the backend skeleton on FastAPI is functional, the frontend on Next.js is evolving toward chat-as-primary-surface, and the conversational AI core (spec 022) is actively being implemented with hierarchical retrieval, memory, and tool-calling support.

## Technology Stack

### Backend

- **Runtime**: Python `3.13.x` (pinned in `.python-version` and `pyproject.toml`).
- **Framework**: FastAPI `0.115.x`, Uvicorn.
- **ORM / migrations**: SQLAlchemy 2, Alembic.
- **Database**: PostgreSQL `17.x` + `pgvector` as the primary vector backend; SQLite is used for unit tests.
- **Queue / background jobs**: Redis `7.x` + a dedicated worker process (`app/worker.py`).
- **Package / env manager**: `uv` (`pyproject.toml` + `uv.lock`).
- **AI runtimes**: Ollama (native `/api/chat`), OpenRouter (OpenAI-compatible), and deterministic `template` fallback.
- **Key libraries**: `pydantic-settings`, `psycopg[binary]`, `redis`, `pwdlib[argon2]`, `pgvector`, `charset-normalizer`.

### Frontend

- **Runtime**: Node.js `>=22.x`.
- **Framework**: Next.js `16.2.4`, React `19.2.0`, TypeScript `5.8.3`.
- **Styling**: Tailwind CSS `4.1.13` with CSS-based configuration.
- **UI primitives**: Radix UI + shadcn/ui-style components in `components/ui/`.
- **Forms / validation**: `react-hook-form`, Zod `4.1.8`.
- **Tables**: TanStack Table.
- **Icons**: Lucide.
- **Testing**: Vitest + `@testing-library/react` + `jsdom`.
- **Linting / formatting**: ESLint (Next.js flat config) + Prettier.

### Infrastructure

- **Container runtime**: Podman / Docker Compose (`infra/docker-compose.yml`).
- **Pinned images** (no `latest` tags):
  - `pgvector/pgvector:pg17`
  - `redis:7.4-alpine`
  - `qdrant/qdrant:v1.16.3` (optional, profile `vector`)
  - `ollama/ollama:0.19.0` (optional, profile `ai`)
  - `python:3.13-slim` (backend Dockerfile)
- **Task runner**: `Taskfile.yml` via `go-task`.

## Repository Structure

```
.
├── backend/               # FastAPI backend, worker, tests, Alembic migrations
│   ├── app/
│   │   ├── api/routes/    # FastAPI routers (REST + OPDS)
│   │   ├── core/          # config, auth, logging, version surfaces
│   │   ├── models/        # SQLAlchemy ORM models
│   │   ├── schemas/       # Pydantic request/response schemas
│   │   ├── services/      # business logic
│   │   │   ├── conversational/   # spec 022 core: ChatService, LlmClient, retrieval, memory
│   │   │   ├── ingestion/        # scan, extract, upsert
│   │   │   └── scan_jobs/        # scan job lifecycle
│   │   ├── db.py          # SQLAlchemy engine + session dependency
│   │   ├── main.py        # FastAPI app factory
│   │   └── worker.py      # Redis-backed worker CLI entrypoint
│   ├── alembic/           # Alembic migrations
│   ├── tests/             # pytest suite
│   └── pyproject.toml     # backend package metadata + tool config
├── frontend/              # Next.js web application
│   ├── app/               # App Router pages + API proxy routes
│   ├── components/        # React components (admin, catalog, reader, chat, ui, ...)
│   ├── lib/               # API clients, schemas, server helpers, hooks
│   ├── tests/             # Vitest tests (unit + integration)
│   └── package.json
├── infra/                 # docker-compose.yml + README
├── scripts/               # Utility scripts (versioning, experiments)
├── specs/                 # Spec Kit feature specifications
├── docs/                  # Architecture, API, ADR, process, vision
├── .grok/skills/          # Project-specific AI skills (/aristotle, /khome-review, ...)
├── .github/               # Copilot + Spec Kit agent instructions and prompts
├── .specify/              # Spec Kit constitution, templates, scripts
├── .beads/                # Lightweight issue tracking (no-db: true)
├── data/                  # Local runtime data and smoke-library samples
├── worklog/               # Session handoff notes (YYYY-MM.md)
└── version.json           # Canonical product version + version surfaces
```

### Backend module divisions

- `app/api/routes/`: HTTP surface. REST API lives under `/api/v1`; OPDS under `/opds/v1`.
- `app/core/`: configuration (`config.py`), session auth (`auth.py`), logging, version surfaces, runtime health, transactions.
- `app/models/`: ORM entities: `storage_root`, `content_item`, `content_file`, `content_text`, `user_account`, `user_reader_state`, `user_content_artifact`, `scan_job`, `conversation`, `user_note`, `saved_selection`, etc.
- `app/schemas/`: Pydantic DTOs per domain.
- `app/services/`: business logic. Notable subpackages:
  - `ingestion/`: discovery, archive handling, metadata/text extraction, upsert, checkpoints, progress.
  - `scan_jobs/`: lifecycle, queries, reconciliation of scan jobs.
  - `conversational/`: spec 022 — `chat_service.py`, `llm_client.py`, `retrieval_service.py`, `memory_service.py`, `conversation_store.py`, `polyphony.py`.
- `app/worker.py`: CLI entry point for the background worker consuming the Redis scan queue.

### Frontend module divisions

- `app/`: Next.js App Router. Internal proxy routes under `app/api/internal/*-proxy/` forward to the backend so the browser can talk to `/api/v1` without CORS issues.
- `components/`: domain-organized components — `admin/`, `app/`, `auth/`, `catalog/`, `reader/`, `lyceum/`, `personal/`, `ui/`.
- `lib/api/`: typed API client wrappers.
- `lib/server/`: server-side helpers (session, personalization, reader, admin).
- `lib/schemas/`: shared Zod schemas.

## Build and Test Commands

All common commands are exposed via `Taskfile.yml` at the repository root. Use `task` (go-task) from the repo root.

### Setup

```bash
task setup              # install backend deps (uv sync --dev) + frontend deps (npm install)
task dev:bootstrap      # infra:up + backend:setup + backend:migrate + frontend:setup
```

### Infrastructure (PostgreSQL + Redis)

```bash
task infra:up           # postgres + redis only (recommended dev mode)
task infra:up-full      # postgres + redis + backend + worker containers
task infra:up-vector    # optional Qdrant profile
task infra:up-ai        # optional Ollama profile
task infra:down
```

### Backend

```bash
cd backend
uv run alembic upgrade head                 # apply migrations
uv run uvicorn app.main:app --reload        # dev server on http://127.0.0.1:8000/api/v1
uv run python -m app.worker                 # background worker (daemon)
uv run python -m app.worker --batch         # drain queue and exit
uv run python -m app.worker --once          # process one job and exit

# Quality gates
uv run ruff check .
uv run pytest
```

Equivalents via `task`:

```bash
task backend:dev
task backend:worker
task backend:migrate
task backend:lint
task backend:test
task backend:revision NAME=add_feature
task backend:db-dump
task backend:db-restore FILE=path/to/dump.sql
```

### Frontend

```bash
cd frontend
npm install
npm run dev                                 # http://127.0.0.1:3000
npm run build
npm run typecheck
npm run lint
npm run test
```

Equivalents via `task`:

```bash
task frontend:setup
task frontend:dev
task frontend:build
task frontend:typecheck
task frontend:lint
task frontend:test
```

### Combined quality gates

```bash
task quality              # backend lint + backend tests + frontend typecheck + frontend lint + frontend tests
task version:check        # validate product version and version surfaces
task release:check        # version:check + quality + frontend:build
```

### Version management

Canonical product version lives in `version.json`.

```bash
task version:show
task version:set VERSION=0.2.0
task version:check
```

Surfaces include: `version.json`, `backend/pyproject.toml`, `frontend/package.json`, REST API prefix (`/api/v1`), OPDS prefix (`/opds/v1`), Alembic head, parser traceability, AI runtime contract, and pinned infra images.

## Local Development Workflow

Recommended hybrid dev mode:

1. `task infra:up` — start PostgreSQL and Redis in containers.
2. `task backend:migrate` — apply Alembic migrations.
3. In one terminal: `task backend:dev`.
4. In another terminal (optional): `task backend:worker`.
5. In a third terminal: `task frontend:dev`.

Expected local URLs:

- Frontend: `http://127.0.0.1:3000`
- Backend API: `http://127.0.0.1:8000/api/v1`
- OPDS: `http://127.0.0.1:8000/opds/v1`

### If the catalog is empty

Create a `storage_root`, point it at real files (`fb2`, `txt`, `pdf`, `epub`), and run a scan. A sample folder is provided at `<repo-root>/data/smoke-library`.

PowerShell example:

```powershell
$root = Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/storage-roots -Method Post -ContentType 'application/json' -Body (@{ name = 'Local Smoke Library'; source_type = 'documents'; root_path = 'C:\path\to\khomeLib\data\smoke-library'; scan_mode = 'manual'; trust_level = 'normal'; priority = 100 } | ConvertTo-Json)
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/admin/scan -Method Post -ContentType 'application/json' -Body (@{ storage_root_ids = @($root.id); mode = 'full' } | ConvertTo-Json)
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/content-items
```

## Code Style Guidelines

### Python (backend)

- Target version: Python 3.13 (`target-version = "py313"` in Ruff).
- Line length: `100`.
- Enabled Ruff rules: `E`, `F`, `I`, `B`.
- Per-file ignores:
  - `alembic/versions/*`: `E501`
  - `tests/*`: `E501`
- First-party package is `app`; imports should be grouped accordingly (`known-first-party = ["app"]`).
- Use `from __future__ import annotations` where helpful.
- Prefer type hints. Use `Annotated[Session, Depends(get_db)]` style for FastAPI dependencies.
- Keep business logic in `app/services/`; routers should be thin.
- Use `app.core.config.get_settings()` for configuration; settings are read from `.env` and environment variables with the `KHOMELIB_` prefix.
- Logging: use the standard library `logging.getLogger(__name__)` after `configure_logging(...)`.

### TypeScript / React (frontend)

- Strict TypeScript (`strict: true`).
- Path alias `@/` maps to the project root.
- Prefer separate type imports (`@typescript-eslint/consistent-type-imports` is enforced).
- Unused vars prefixed with `_` are allowed.
- UI primitives live in `components/ui/`; prefer Radix + Tailwind over custom implementations.
- Forms use `react-hook-form` + Zod via `@hookform/resolvers`.
- Server-side session helpers are in `lib/server/`; browser-side API clients in `lib/api/`.

## Testing Instructions

### Backend

- Framework: pytest.
- Test directory: `backend/tests/`.
- Default tests use an in-memory SQLite database created from `Base.metadata`.
- PostgreSQL integration tests are marked with `pg_integration` and require a live Postgres with pgvector and a migrated schema.
- Fixtures in `tests/conftest.py` provide:
  - `db_session` — isolated SQLite session.
  - `client` — FastAPI `TestClient` with DB override.
  - `fake_scan_queue` / `fake_worker_queues` — in-memory Redis stub.
  - `process_single_queued_scan` — helper to drain one queued scan job.
- Run: `task backend:test` or `cd backend && uv run pytest`.

### Frontend

- Framework: Vitest with `jsdom`.
- Test files: `frontend/tests/**/*.spec.ts` and `*.spec.tsx`.
- Setup file: `frontend/tests/setup.ts`.
- Run: `task frontend:test` or `cd frontend && npm run test`.

### Manual smoke tests

- Catalog browse: open `/catalog` after populating a storage root.
- Reader: open an item and verify `/items/{id}/read`.
- Chat: open `/chat` and verify the conversational endpoint responds (set `KHOMELIB_AI_CHAT_PROVIDER=template` for a deterministic offline response).
- Admin: log in as the first registered user (auto-admin) and use `/admin/scan-jobs`.

## Security Considerations

- **Session auth**: backend issues an HTTP-only session cookie (`khomelib_session` by default). The first registered user becomes admin automatically.
- **Admin fallback**: HTTP Basic auth is available only if `KHOMELIB_ADMIN_PASSWORD` is explicitly set; it is intended for bootstrap/recovery.
- **Secrets**: copy `.env.example` to `.env` and keep real secrets (OpenRouter API key, DB password) only in `.env` (it is gitignored).
- **Do not commit**: `.env`, runtime data (`data/runtime/*`, `data/conversation-*`, `data/exports`), logs, `.venv`, `node_modules`, `.next`.
- **CORS**: frontend proxies API calls through Next.js internal routes (`app/api/internal/*-proxy/`) so the browser does not talk directly to the backend.
- **SQL injection**: use SQLAlchemy ORM / parameterized queries; avoid raw SQL except in migrations.
- **File system**: storage roots are user-configured paths; validate paths and do not allow traversal outside registered roots.
- **AI safety**: AI responses must be grounded and cite sources; the `template` provider exists so AI features degrade gracefully when no external model is available.

## Development Process (Tiered + Spec Kit)

See `docs/process.md` for the full process. Summary:

- **Tier 0** — tactical fixes: clear commit + relevant gates.
- **Tier 1** — features / evolution: short plan or design note, optional beads, `worklog/YYYY-MM.md` handoff.
- **Tier 2** — guiding / architectural / pivots: full `spec.md` + `plan.md` + research, update vision/architecture/skills.

For significant cross-cutting or user-facing work, create/update a spec under `specs/[###-feature-name]/`.

### Lightweight tracking

- Use `worklog/YYYY-MM.md` for session handoff notes (preferred for Tier 0/1).
- Use beads (`bd`) minimally for Tier 1/2 visibility.
  - `bd ready` / `bd prime` — refresh context.
  - `bd show <id>`, `bd update <id> --claim`, `bd close <id>`.
  - `bd remember "insight"` — persistent knowledge.
- Beads operates in `no-db: true` mode; `.beads/issues.jsonl` is the source of truth. `bd dolt push` is optional.

### Spec Kit workflow

For Tier 2 work, follow the Spec Kit flow in `.github/agents/` and `.specify/`:

```
/speckit.constitution -> /speckit.specify -> optional /speckit.clarify
  -> /speckit.plan -> optional /speckit.checklist or /speckit.analyze
  -> /speckit.tasks -> implementation
```

### Project skills

Load relevant `.grok/skills/` at the start of sessions:

- `/aristotle` — overall AI-first vision.
- `/khome-review` — review and planning.
- `/retrieval-design`, `/synthesis-strategy`, `/on-demand-materialization` — for retrieval/RAG work.
- `/spec-evolution` — when evolving old specs toward spec 022.
- `/conversational-memory`, `/ai-companion-ux`, `/tool-calling-reliability` — for conversational core work.

### Session completion protocol

1. Run quality gates if code changed (`task version:check`, lints, relevant tests).
2. Update tracking: beads (optional) or `worklog/` entry.
3. Commit with a clear message.
4. Push:
   ```bash
   git pull --rebase
   git push
   git status   # must show "up to date with origin"
   ```
5. Work is **not complete** until `git push` succeeds.
6. Leave handoff context: what was done, key decisions, what is next, which skills to load.

## Runtime Architecture

### Services

- **Backend API**: FastAPI synchronous-by-default HTTP service. Loads settings from `.env`, wires routers, runs AI provider warmup on startup.
- **Worker**: separate Python process polling a Redis list (`khomelib:scan-jobs` by default). Handles scan jobs asynchronously; heavy ingestion does **not** run inside the HTTP request/response cycle.
- **PostgreSQL**: primary database with `pgvector` extension for vector storage.
- **Redis**: queue and lightweight runtime state.
- **Ollama / Qdrant**: optional, started via compose profiles.

### Data flow

- **Indexing**: storage root registry -> scanner -> metadata extraction -> `content_items` / `content_files` / `content_texts` -> optional embeddings.
- **Catalog search**: query -> metadata projection on `content_items` (author-gated grouped list UX); full-text search is scoped to personal artifacts only.
- **AI chat**: user message -> `ChatService` -> `MemoryService` (personal context + conversation history) -> `ConversationalRetrievalService` (personal -> coarse semantic -> fine chunks + on-demand materialization) -> `LlmClient` (tool loop with executor) -> streamed or complete response with sources and suggested actions.

### Storage principles

- Books and documents stay in their original storage roots.
- The local system keeps the index, covers, cache, AI artifacts, and user-scoped personal copies.
- Canonical raw book text is **not** stored in PostgreSQL; metadata-only `content_texts` and user personal artifacts (in filesystem + metadata in DB) hold searchable text layers.
- Each physical file belongs to exactly one `storage_root` and one `content_item`.

## Version and Release Policy

- Product version is canonical in `version.json`.
- Synced surfaces: `version.json`, `backend/pyproject.toml`, `frontend/package.json`.
- Validation-only surfaces: GUI version, backend runtime version, API namespaces (`/api/v1`, `/opds/v1`), Alembic head, parser traceability, AI runtime contract, pinned Docker images.
- Release preflight: `task release:check` runs `version:check`, `quality`, and `frontend:build`.
- Container images must use pinned tags; `latest` is prohibited for runtime services.

## AI / Conversational Core Notes (spec 022)

- The current branch focuses on the conversational core. Key files:
  - `backend/app/services/conversational/`
  - `backend/app/api/routes/ai.py`
  - `frontend/app/chat/page.tsx`
  - `docs/architecture-ai-conversational.md`
  - `specs/022-conversational-core/`
- The LLM abstraction (`LlmClient`) supports:
  - Native Ollama `/api/chat`
  - OpenAI-compatible providers (OpenRouter)
  - Deterministic `template` fallback
- Retrieval is hierarchical: personal context (level 0) -> coarse book-level semantic (level 1) -> fine chunk retrieval + on-demand materialization (level 2).
- Memory includes PostgreSQL-backed conversation history (`conversations`, `conversation_turns`, PostgreSQL-only `conversation_turn_embeddings`) and a basic user profile built from artifacts and history.
- When modifying conversational code, run `tests/test_ai_api.py` and any conversational tests; keep retrieval traceability and source attribution intact.

## Non-Interactive Shell Commands

**ALWAYS use non-interactive flags** with file operations to avoid hanging on confirmation prompts.

Shell commands like `cp`, `mv`, and `rm` may be aliased to include `-i` (interactive) mode on some systems, causing the agent to hang indefinitely waiting for y/n input.

**Use these forms instead:**

```bash
# Force overwrite without prompting
cp -f source dest           # NOT: cp source dest
mv -f source dest           # NOT: mv source dest
rm -f file                  # NOT: rm file

# For recursive operations
rm -rf directory            # NOT: rm -r directory
cp -rf source dest          # NOT: cp -r source dest
```

**Other commands that may prompt:**

- `scp` - use `-o BatchMode=yes` for non-interactive
- `ssh` - use `-o BatchMode=yes` to fail instead of prompting
- `apt-get` - use `-y` flag
- `brew` - use `HOMEBREW_NO_AUTO_UPDATE=1` env var

## Useful References

- `README.md` — product overview and quick start.
- `docs/process.md` — tiered development process.
- `docs/architecture.md` and `docs/architecture-ai-conversational.md` — architecture blueprints.
- `docs/api.md` — API contract.
- `docs/database.md` — database design.
- `.specify/memory/constitution.md` — project constitution.
- `.grok/skills/README.md` — available project skills.
- `Taskfile.yml` — all automation commands.
