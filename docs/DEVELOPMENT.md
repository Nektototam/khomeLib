# Development Guide — Аристотель (khomeLib)

This guide provides technical context for developers and AI coding agents working on the project.

**Project language:** Documentation and handoff notes use Russian; technical identifiers, commands, and code remain in English.

## Project Overview

`khomeLib` is the repository codename; the product name is **Аристотель**. It is a local-first, AI-oriented book and document library system designed to run on top of a NAS or other attached storage roots (Flibusta-style and other catalogs).

### Core Goals

- Index books and documents from multiple attachable `storage roots` (NAS, local folders, external drives).
- Provide a modern web UI for metadata-only catalog search, reading, and personal work with text.
- Support basic authentication, personalization, and a simple role model where the admin is a user with a role flag.
- Provide an OPDS feed for external readers.
- Add an AI companion layer: retrieval/semantic tools beyond catalog fallback, questions to a specific book, explanation of difficult passages, and cross-book synthesis.

### Current Status

The backend skeleton on FastAPI is functional, the frontend on Next.js is evolving toward chat-as-primary-surface, and the conversational AI core (spec 022) is actively being implemented with hierarchical retrieval, memory, and tool-calling support.

## Technology Stack

### Backend

- **Runtime**: Python `3.13.x` (pinned in `.python-version` and `pyproject.toml`).
- **Framework**: FastAPI `0.115.x`, Uvicorn.
- **ORM / migrations**: SQLAlchemy 2, Alembic.
- **Database**: PostgreSQL `18.x` + `pgvector` as the primary vector backend; SQLite is used for unit tests.
- **Queue / background jobs**: Redis `7.x` + a dedicated worker process (`app/worker.py`).
- **Package / env manager**: `uv` (`pyproject.toml` + `uv.lock`).
- **AI runtimes**: Ollama (native `/api/chat`), OpenRouter (OpenAI-compatible), central `nekto` gateway (`fast`/`strong` model routing), and deterministic `template` fallback.
- **Key libraries**: `pydantic-settings`, `psycopg[binary]`, `redis`, `pwdlib[argon2]`, `pgvector`, `charset-normalizer`.

### Frontend

- **Runtime**: Node.js `>=26.x` (current LTS).
- **Framework**: Next.js `16.4.x`, React `19.3.x`, TypeScript `6.0.x` (`@typescript/native` `7.x`).
- **Styling**: Tailwind CSS `4.3.x` with CSS-based configuration.
- **UI primitives**: Radix UI + shadcn/ui-style components in `components/ui/`.
- **Forms / validation**: `react-hook-form`, Zod `4.6.x`.
- **Tables**: TanStack Table via shared `DataTable` in `frontend/components/ui/data-table.tsx`.
- **Icons**: Lucide.
- **Testing**: Vitest + `@testing-library/react` + `jsdom`.
- **Linting / formatting**: ESLint (Next.js flat config) + Prettier.

### Infrastructure

- **Container runtime**: Podman / Docker Compose (`infra/docker-compose.yml`).
- **Pinned images** (no `latest` tags):
  - `pgvector/pgvector:pg18`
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
├── .grok/skills/          # Project-specific AI skills
├── .github/               # Workflows, issue templates, instructions
├── data/                  # Local runtime data and smoke-library samples
├── worklog/               # Session handoff notes (YYYY-MM.md)
└── version.json           # Canonical product version + version surfaces
```

### Backend Module Divisions

- **`app/api/routes/`**: HTTP surface. REST API lives under `/api/v1`; OPDS under `/opds/v1`.
- **`app/core/`**: Configuration (`config.py`), session auth (`auth.py`), logging, version surfaces, runtime health, transactions.
- **`app/models/`**: ORM entities: `storage_root`, `content_item`, `content_file`, `content_text`, `user_account`, `user_reader_state`, `user_content_artifact`, `scan_job`, `conversation`, `user_note`, `saved_selection`, etc.
- **`app/schemas/`**: Pydantic DTOs per domain.
- **`app/services/`**: Business logic. Notable subpackages:
  - `ingestion/`: discovery, archive handling, metadata/text extraction, upsert, checkpoints, progress.
  - `scan_jobs/`: lifecycle, queries, reconciliation of scan jobs.
  - `conversational/`: spec 022 — `chat_service.py`, `llm_client.py`, `retrieval_service.py`, `memory_service.py`, `conversation_store.py`, `polyphony.py`.
- **`app/worker.py`**: CLI entry point for the background worker consuming the Redis scan queue.

### Frontend Module Divisions

- **`app/`**: Next.js App Router. Internal proxy routes under `app/api/internal/*-proxy/` forward to the backend so the browser can talk to `/api/v1` without CORS issues.
- **`components/`**: Domain-organized components — `admin/`, `app/`, `auth/`, `catalog/`, `reader/`, `lyceum/`, `personal/`, `ui/`.
- **`lib/api/`**: Typed API client wrappers.
- **`lib/server/`**: Server-side helpers (session, personalization, reader, admin).
- **`lib/schemas/`**: Shared Zod schemas.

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

`task infra:*` выбирает `docker compose` или `podman compose` автоматически (Windows/macOS/Linux). Принудительно: `task infra:up COMPOSE_CMD="podman compose"` или `COMPOSE_CMD` в `.env`.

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

### Combined Quality Gates

```bash
task quality              # backend lint + backend tests + frontend typecheck + frontend lint + frontend tests
task version:check        # validate product version and version surfaces
task release:check        # version:check + quality + frontend:build
```

## Local Development Workflow

Recommended hybrid dev mode:

1. `task infra:up` — start PostgreSQL and Redis in containers.
2. `task backend:migrate` — apply Alembic migrations.
3. In one terminal: `task backend:dev`.
4. In another terminal (optional): `task backend:worker`.
5. In a third terminal: `task frontend:dev`.

В Cursor/VS Code **Run Task** по умолчанию шлёт все задачи в один terminal. Для `backend:dev` / `frontend:dev` / `backend:worker` в репозитории есть `.vscode/tasks.json` с `panel: dedicated`. Либо запускайте их из отдельных терминалов, либо одной задачей `dev` (все три параллельно).

**Expected local URLs:**
- Frontend: `http://127.0.0.1:3000`
- Backend API: `http://127.0.0.1:8000/api/v1`
- OPDS: `http://127.0.0.1:8000/opds/v1`

### If the Catalog is Empty

Create a `storage_root`, point it at real files (`fb2`, `txt`, `pdf`, `epub`), and run a scan. A sample folder is provided at `<repo-root>/data/smoke-library`.

## Development Process

The project uses a pragmatic **tiered process** for development:

- **Tier 0** — tactical fixes: clear commit + relevant gates.
- **Tier 1** — features / evolution: short plan or design note, `worklog/YYYY-MM.md` handoff.
- **Tier 2** — guiding / architectural / pivots: full `spec.md` + `plan.md` + research, update vision/architecture/skills.

### Key Points for Developers and AI Agents

- Use **Tier 0 / Tier 1 / Tier 2** thinking (defined in `docs/process.md`).
- Full specifications (`spec.md` + `plan.md`) are primarily for **Tier 2** (guiding/architectural/pivot work).
- For small/Tier 0 work, commit messages and short notes are acceptable.
- Strong quality gates and "never leave work un-pushed" remain non-negotiable.

### Session Completion Protocol

When ending a work session:

1. **File issues / notes for remaining work** — use structured tracking or update docs.
2. **Run quality gates** (if code changed) — Tests, linters, builds, and `task version:check` (bump version + `CHANGELOG.md` for `feat:` / `fix:` / breaking changes).
3. **Update tracking** — Close or advance relevant items.
4. **COMMIT & PUSH ONLY WHEN REQUESTED** — per shared `personal-ecosystem` rules, do not commit, push, or merge unless the user explicitly asks. When pushing upon request:
   ```bash
   git pull --rebase
   git push
   git status  # MUST show "up to date with origin"
   ```
5. **Verify** — all changes committed AND pushed.
6. **Hand off** — leave clear context (updated specs/plans, session notes, or summary).

**CRITICAL RULE:** Work is NOT complete until `git push` succeeds.

## Code Style Guidelines

### Python (Backend)

- **Target version**: Python 3.13 (`target-version = "py313"` in Ruff).
- **Line length**: `100`.
- **Enabled Ruff rules**: `E`, `F`, `I`, `B`.
- **First-party package**: `app`.
- Use `from __future__ import annotations` where helpful.
- Prefer type hints. Use `Annotated[Session, Depends(get_db)]` style for FastAPI dependencies.
- Keep business logic in `app/services/`; routers should be thin.
- Use `app.core.config.get_settings()` for configuration.
- Logging: use `logging.getLogger(__name__)` after `configure_logging(...)`.

### TypeScript / React (Frontend)

- **Strict TypeScript** (`strict: true`).
- **Path alias** `@/` maps to the project root.
- Prefer separate type imports (`@typescript-eslint/consistent-type-imports`).
- Unused vars prefixed with `_` are allowed.
- UI primitives live in `components/ui/`; prefer Radix + Tailwind over custom implementations.
- Forms use `react-hook-form` + Zod via `@hookform/resolvers`.
- Server-side session helpers in `lib/server/`; browser-side API clients in `lib/api/`.

## Testing Instructions

### Backend

- **Framework**: pytest.
- **Test directory**: `backend/tests/`.
- **Default database**: In-memory SQLite.
- **PostgreSQL integration tests**: marked with `pg_integration`; require a live Postgres with pgvector.
- **Fixtures** in `tests/conftest.py` provide: `db_session`, `client`, `fake_scan_queue`, `process_single_queued_scan`.

Run tests:
```bash
task backend:test
# or:
cd backend && uv run pytest
```

### Frontend

- **Framework**: Vitest with `jsdom`.
- **Test files**: `frontend/tests/**/*.spec.ts` and `*.spec.tsx`.
- **Setup file**: `frontend/tests/setup.ts`.

Run tests:
```bash
task frontend:test
# or:
cd frontend && npm run test
```

## Security Considerations

- **Session auth**: Backend issues an HTTP-only session cookie (`khomelib_session` by default). The first registered user becomes admin automatically.
- **Admin fallback**: HTTP Basic auth is available only if `KHOMELIB_ADMIN_PASSWORD` is explicitly set.
- **Secrets**: Copy `.env.example` to `.env` and keep real secrets only in `.env` (gitignored).
- **Do not commit**: `.env`, runtime data, logs, `.venv`, `node_modules`, `.next`.
- **CORS**: Frontend proxies API calls through Next.js internal routes so the browser does not talk directly to the backend.
- **SQL**: Use SQLAlchemy ORM / parameterized queries; avoid raw SQL except in migrations.
- **File system**: Storage roots are user-configured paths; validate paths and do not allow traversal outside registered roots.
- **AI safety**: AI responses must be grounded and cite sources.

## Useful References

- `README.md` — product overview and quick start.
- `docs/process.md` — tiered development process.
- `docs/architecture.md` and `docs/architecture-ai-conversational.md` — architecture blueprints.
- `docs/api.md` — API contract.
- `docs/database.md` — database design.
- `.grok/skills/README.md` — available project skills.
- `Taskfile.yml` — all automation commands.

## Resources for Contributing

- See `CONTRIBUTING.md` for pull request guidelines.
- See `SECURITY.md` for security issue reporting.
- See `CODE_OF_CONDUCT.md` for community guidelines.
