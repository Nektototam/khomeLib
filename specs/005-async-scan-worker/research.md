# Research: Async scan worker

## Decision: Keep admin-facing scan API stable and move execution behind it

### Rationale

- Current operator flow (`storage_root` -> `POST /api/v1/admin/scan` -> `scan_jobs` -> `ingest_events`) already works and should not be thrown away.
- The real bottleneck is execution mode, not the visible contract.
- Preserving the same API keeps frontend/admin UI evolution simple and reduces migration risk.

### Alternatives considered

- **Add a completely new async scan API**: rejected because it creates unnecessary contract churn.
- **Keep sync scan and rely only on limits**: rejected because limits help smoke-runs but do not solve full real-library execution.

## Decision: Introduce queue-backed job execution before full pipeline decomposition

### Rationale

- The existing synchronous ingestion runner already contains useful business logic and now supports archive-aware zip-backed discovery.
- The fastest safe migration path is to move current execution behind a queue/worker boundary first, then split finer stages later.
- This aligns with the constitution principle of evolutionary design.

### Alternatives considered

- **First redesign the entire pipeline into many micro-stages**: rejected as too much change before proving the worker boundary.
- **Run background execution with ad hoc FastAPI background tasks**: rejected because it is weaker operationally than a dedicated worker and does not survive process restarts well.

## Decision: Progress must be persisted in `scan_job.stats`, not only in logs

### Rationale

- Operators need to distinguish real progress from apparent hanging.
- Persisted job stats are already part of the admin contract and survive restarts better than ephemeral process logs.
- The recent real UNC scan showed that long pre-discovery phases are hard to interpret without explicit progress signals.

### Alternatives considered

- **Only write logs**: rejected because logs are not a stable admin-facing contract.
- **Only update final stats at the end**: rejected because it recreates the current black-box feeling for long-running scans.

## Decision: Preserve scan limits as first-class operator controls in async mode

### Rationale

- Real Flibusta-style corpora are large enough that operators need safe sampling and smoke execution modes.
- `max_files` and `max_archive_members_per_archive` proved useful on the real UNC root and should remain part of the contract.
- Limits also help validate worker plumbing before larger full scans.

### Alternatives considered

- **Treat limits as temporary debug-only flags**: rejected because they are clearly useful operational controls.
- **Require separate endpoints for smoke vs full scan**: rejected because the payload flags are enough and keep the API simpler.

## Decision: Handle worker migration as an operator-visible vertical slice

### Rationale

- This is not a pure internal refactor: it changes runtime behaviour, progress semantics, and operational expectations.
- The repository constitution explicitly prefers slices that connect contracts, storage, backend behaviour, and observability.
- A proper spec/task set is warranted before implementing the migration.

### Alternatives considered

- **Quiet backend-only refactor without spec artifacts**: rejected because the change is operationally meaningful and affects production-like behaviour.
