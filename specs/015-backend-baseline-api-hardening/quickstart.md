# Quickstart: Backend Baseline Stabilization and API Contract Hardening

## Goal

Validate that the first backend refactor slice restores a trustworthy backend baseline and introduces representative API contract cleanup without changing core business behavior.

## Preconditions

- current branch: `015-backend-baseline-api-hardening`
- backend virtual environment exists under `backend/.venv`
- local repository state is up to date enough to run backend tests

## Validation Commands

Run from `backend/`:

- `./.venv/Scripts/python.exe -m pytest tests`
- `./.venv/Scripts/python.exe -m ruff check .`

If the project adopts an explicit lint-scope policy for migrations, that policy must be documented in `backend/README.md` before considering this slice complete.

## Manual Smoke Checks

### 1. Version baseline

- reset any relevant caches if needed;
- run backend tests;
- confirm version-related tests reflect the canonical value from the current `version.json` workflow rather than an outdated historical value.

### 2. Representative pagination

Check representative list endpoints such as:

- `GET /api/v1/admin/scan-jobs`
- `GET /api/v1/admin/ingest-events`
- `GET /api/v1/content-items`
- `GET /api/v1/storage-roots`

Smoke expectations:

- valid bounded requests still work;
- oversized `limit` values are rejected by the shared contract rather than executed unchecked.

### 3. Representative structured errors

Use representative not-found/conflict paths, for example:

- missing scan job lookup
- duplicate storage-root conflict
- catalog timeout or representative service unavailability path

Smoke expectations:

- HTTP status code remains correct;
- response body follows the shared structured error envelope for the selected scope.

### 4. Route dependency cleanup

- run the backend suite after mechanical route signature cleanup;
- confirm dependency overrides in `tests/conftest.py` continue to work.

## Completion Signal

This slice is ready to hand off only when:

- backend validation is reproducibly green on the agreed scope;
- representative list endpoints use the shared bounded pagination contract;
- representative error paths return the shared structured envelope;
- route dependency signatures no longer communicate a false nullable contract.
