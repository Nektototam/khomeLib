# Tasks: Async scan worker

## Phase 1 - Contracts and persistence

- [x] Add queue-ready scan payload model and serialization boundary for worker execution.
- [x] Extend `scan_job.stats`/metadata handling so queued and running jobs can publish incremental progress safely.
- [x] Decide and codify duplicate-run policy for the same `storage_root` while a scan is active.

## Phase 2 - Worker runtime skeleton

- [x] Scaffold initial `worker/` Python package or entrypoint aligned with the existing repo layout.
- [x] Wire Redis-backed queue bootstrap using current environment configuration.
- [x] Implement worker command that consumes queued scan jobs and invokes the ingestion service.

## Phase 3 - Backend enqueue path

- [x] Refactor `POST /api/v1/admin/scan` to persist a job and enqueue work instead of running the whole scan inline.
- [x] Preserve current request payload contract including `mode`, `max_files`, and `max_archive_members_per_archive`.
- [x] Return admin-visible job states compatible with current clients.

## Phase 4 - Progress and observability

- [x] Update worker execution to write incremental `scan_job.status` and `scan_job.stats` during processing.
- [x] Ensure `ingest_events` appear progressively and remain diagnostically useful before job completion.
- [x] Document degraded/error behaviour when Redis or worker is unavailable.

## Phase 5 - Verification and rollout

- [x] Add backend tests for enqueue-only API behaviour and observable job lifecycle.
- [x] Add worker-level tests or execution harness tests for happy path and failure path.
- [x] Validate limited real scan against the UNC Flibusta root via worker execution.
- [x] Update `docs/api.md`, `docs/ingestion.md`, `infra/README.md`, and `worker/README.md`.
