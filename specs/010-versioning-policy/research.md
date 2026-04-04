# Research: Versioning policy implementation

## Decision: Use a root `version.json` as the canonical product-version manifest

### Rationale

- The repository spans backend, frontend, worker, infra, and Taskfile automation, so the canonical product version cannot safely live inside only one runtime-specific manifest.
- A structured root manifest is easy to read from Taskfile-driven tooling, backend utilities, frontend build-time sync, and release validation without coupling the workflow to npm-only or Python-only metadata.
- The spec clarification explicitly selected `version.json` as the source of truth and requires declarative metadata for version surfaces.

### Alternatives considered

- **Root `VERSION` text file**: rejected because it does not naturally carry declarative metadata about version surfaces.
- **Backend `pyproject.toml` as source of truth**: rejected because product versioning must span frontend and infra without treating Python packaging as the owner of the whole release.
- **Frontend `package.json` as source of truth**: rejected because it would make the release workflow frontend-centric in a multi-surface repository.

## Decision: Represent version surfaces declaratively inside `version.json`

### Rationale

- `task version:show` and `task version:check` need one canonical document that tells them which surfaces exist, which are auto-synced, and which are validation-only.
- Declarative descriptors avoid hardcoding the full release topology independently in multiple task commands.
- The manifest can stay intentionally narrow: it describes product version and release-relevant surfaces without becoming a full system snapshot.

### Alternatives considered

- **Store only `productVersion`**: rejected because every task would need its own embedded knowledge of the checked surfaces.
- **Store a full release snapshot in `version.json`**: rejected as too heavy and too likely to drift from actual runtime state.

## Decision: Auto-update only product-version surfaces; validate everything else

### Rationale

- Product-version surfaces are mechanical synchronization targets and should not require repetitive manual edits.
- API namespace, Alembic state, parser/extractor versioning, AI runtime contract, and pinned image versions are deliberate release decisions, not text fields that should be silently rewritten by automation.
- This keeps version tasks safe-by-default while still making release drift highly visible.

### Alternatives considered

- **Auto-update all version surfaces**: rejected because it risks hiding breaking changes or operationally significant shifts behind a convenience command.
- **Validation-only tasks with no automatic updates**: rejected because it would preserve too much manual toil for obvious SemVer synchronization work.

## Decision: Implement version management through `Taskfile.yml` backed by a small Python helper

### Rationale

- The repo already standardizes backend automation around `uv`, Python 3.13, and Taskfile commands.
- A Python helper can safely read and rewrite JSON/TOML while producing structured validation output for task commands.
- This is more portable and testable than PowerShell-only automation and lighter than introducing a dedicated npm-based release tool.

### Alternatives considered

- **Pure Taskfile shell logic**: rejected because structured manifest updates and multi-surface validation become brittle quickly.
- **PowerShell-only helper**: rejected because it would bias the workflow toward Windows even though the product also targets Linux/container runtime.
- **Node-based helper**: rejected because version management is repository-wide enabling work, not a frontend-owned workflow.

## Decision: Treat backend and frontend package metadata as derived product-version surfaces

### Rationale

- The backend currently hardcodes `FastAPI(version="0.1.0")`, and the frontend currently has `package.json.version` plus a GUI badge sourced through `frontend/lib/app-version.ts`.
- The cleanest shape is to sync product version into runtime/package metadata surfaces, then make GUI-visible and backend-visible version information derive from those synchronized surfaces instead of duplicating literals.
- This satisfies the requirement that GUI-visible version and release version never drift silently.

### Alternatives considered

- **Read root `version.json` directly in every runtime at request/render time**: rejected as unnecessary coupling when build/runtime metadata can be derived during sync.
- **Leave existing literals in place and validate them only**: rejected because it keeps duplicate writable sources for the same product version.

## Decision: Extend `release:check` with version validation instead of inventing a separate release preflight

### Rationale

- `docs/versioning.md` already documents `task release:check` as the release preflight entry point.
- Version validation belongs in that same gate, alongside backend/frontend quality checks, so release readiness remains discoverable and easy to explain.
- Keeping one preflight entry point respects the existing operator/developer workflow.

### Alternatives considered

- **Separate `task release:version-check` only**: rejected because it fragments the release gate and makes it easier to skip version validation.
- **Run version checks outside Taskfile**: rejected because the spec explicitly calls for task-oriented version management.

## Current repository facts that drive the design

- `Taskfile.yml` already contains `release:check`, `quality`, backend lint/test, frontend typecheck/test/build, and is the obvious integration point for `version:*` commands.
- `backend/app/main.py` hardcodes FastAPI `version="0.1.0"`; this is a product-version surface candidate that should become derived from synchronized metadata.
- `frontend/package.json` currently holds `version: "0.1.0"`, and `frontend/app/layout.tsx` renders a GUI-visible badge through `getAppVersionLabel()`.
- API namespaces are currently `/api/v1` and `/opds/v1` and should remain validation-only surfaces.
- Database release state is currently anchored in Alembic revisions and queried in tests via `alembic_version`.
- Parser traceability already exists through `parser_name` and `parser_version` columns.
- AI runtime contract already has concrete surfaces in backend settings: provider, model, dimensions, vector backend, and Ollama URL/model usage.
- Infra image versions are pinned in `infra/docker-compose.yml` and should be checked, not rewritten automatically.
