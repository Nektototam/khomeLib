# Research: Backend Baseline Stabilization and API Contract Hardening

## Decision 1: Use a reproducible backend validation baseline before any deeper refactor work

- **Decision**: The slice should start by restoring a reproducible backend baseline using the agreed backend commands for tests and lint.
- **Rationale**:
  - structural refactors are hard to reason about when the suite is already red for stale or unrelated reasons;
  - the current repository already surfaced a concrete versioning-test mismatch and lint drift, so baseline stabilization is a real prerequisite.
- **Alternatives considered**:
  - **Ignore current failures and continue refactoring** — rejected because it mixes old noise with new regressions.
  - **Narrow the slice to just route cleanup** — rejected because route cleanup on a red baseline weakens confidence.

## Decision 2: Reuse the existing `ErrorResponse` schema instead of inventing a new API error shape

- **Decision**: Representative structured error work should build on `backend/app/schemas/common.py` and standardize usage of `ErrorResponse` / `ErrorDetails`.
- **Rationale**:
  - the repository already has the right primitive schemas;
  - reusing them minimizes conceptual churn and improves compatibility with current backend structure.
- **Alternatives considered**:
  - **Introduce a brand-new error envelope** — rejected as unnecessary churn.
  - **Keep raw `detail` payloads everywhere** — rejected because it preserves inconsistency.

## Decision 3: Roll out bounded pagination on representative endpoints first

- **Decision**: This slice should introduce one reusable pagination contract and apply it first to representative list endpoints rather than attempting a risky all-at-once rewrite.
- **Initial target scope**:
  - `/api/v1/admin/scan-jobs`
  - `/api/v1/admin/ingest-events`
  - `/api/v1/content-items`
  - `/api/v1/storage-roots`
- **Rationale**:
  - these endpoints are both user-visible and operator-visible;
  - they currently expose repeated `limit`/`offset` patterns and are enough to validate the reusable contract.

## Decision 4: Treat route dependency cleanup as mechanical honesty, not behavioral change

- **Decision**: Remove nullable-default dependency signatures such as `db: DbSession = None` and `current_user: CurrentUser = None` because they are not the real runtime contract.
- **Rationale**:
  - FastAPI dependencies are required in these handlers;
  - the current signature style weakens typing and communicates a false nullable contract.
- **Alternatives considered**:
  - **Leave them as-is because FastAPI still injects correctly** — rejected because the cleanup is cheap and clarifies intent.

## Decision 5: Keep Alembic/migration lint policy explicit

- **Decision**: If historical migrations remain noisy, the project must either clean them deliberately or document the lint scope intentionally; hidden tribal exceptions are not acceptable.
- **Rationale**:
  - the repository currently has style drift in both application files and migration history;
  - Speckit-compatible planning should make the chosen policy visible before implementation starts.
- **Alternatives considered**:
  - **Pretend full-scope lint already passes** — rejected because it hides the current state.
  - **Silently ignore migration files forever** — rejected unless clearly documented as policy.
