# Research: Scan Job Lifecycle Controls

## Decision: Persist the original scan request on each `scan_job`

### Rationale

- `resume` must work for both single-root and aggregated multi-root jobs.
- The current model only stores `storage_root_id` as a summary pointer and loses the full original request shape.
- Persisting the request payload keeps resume deterministic and avoids reconstructing intent from partial stats.

### Alternatives considered

- **Infer resume scope from `storage_root_id` and `stats`**: rejected because aggregated jobs already store `storage_root_id = null` and stats do not preserve the full request.
- **Create a brand-new job on resume**: rejected because it breaks the requirement to continue the same job/history entry.

## Decision: Model delete as archive-from-history, not physical rollback

### Rationale

- The constitution explicitly treats `scan_jobs` and adjacent ingestion artifacts as persisted operational truth.
- Operators need cleaner history, not a destructive undo of already discovered or extracted catalog data.
- Archive semantics let the UI remove noise while preserving traceability for diagnostics and future audits.

### Alternatives considered

- **Hard-delete the `scan_jobs` row**: rejected because it erases useful operational history and complicates debugging of partial results.
- **Delete the job and all related ingest results**: rejected because the spec scopes delete to history visibility, not data rollback.

## Decision: Use cooperative control requests with checkpoint polling inside ingestion

### Rationale

- The current worker dequeues a job once and then runs `run_basic_scan(...)` linearly with no external interruption.
- A safe MVP can check for control requests at natural boundaries (before/after root and file processing) and stop gracefully.
- This approach preserves the current worker architecture and matches the constitution principle of evolutionary design.

### Alternatives considered

- **Terminate the worker process to cancel a job**: rejected because it is coarse, unsafe, and would also interrupt unrelated work.
- **Introduce a heavier orchestration framework first**: rejected because it adds complexity before proving the lifecycle slice.

## Decision: Resume the same job by re-queueing it from a persisted checkpoint

### Rationale

- The feature requires pause/resume without starting a new history entry.
- Re-queueing the same `scan_job` after clearing a pause marker preserves operator context, links, and accumulated progress.
- A persisted checkpoint gives the worker an explicit place to continue from after resume.

### Alternatives considered

- **Clone the paused job into a fresh queued job**: rejected because it fragments history and breaks existing detail links.
- **Always restart the full scan from zero**: rejected because it defeats the purpose of pause/resume on large libraries.

## Decision: Expose lifecycle controls through the existing admin API/UI surface

### Rationale

- The repository already has `/api/v1/admin/scan-jobs`, Next admin pages, server actions, and live refresh components.
- Reusing the same surface keeps the feature as a clear vertical slice rather than a hidden backend-only capability.
- The same-origin admin proxy pattern already exists for browser-side live refresh and fits incremental UI expansion.

### Alternatives considered

- **Introduce a separate control-only API namespace**: rejected because it would create unnecessary contract sprawl.
- **Keep controls backend-only and rely on manual DB edits/CLI**: rejected because the feature is explicitly operator-facing.

## Decision: Represent pending operator intent separately from terminal/steady-state job status

### Rationale

- For `running` jobs, a pause/cancel request may be accepted before the worker reaches a cooperative checkpoint.
- The UI needs a way to show "request accepted" without lying that the job is already paused or cancelled.
- A small persisted control-request field allows the frontend to disable duplicate actions and explain transitional behavior.

### Alternatives considered

- **Immediately flip `status` to `paused` or `cancelled` on request receipt**: rejected because the worker may still be finishing an in-flight unit of work.
- **Hide transitional state entirely and wait for the next worker checkpoint**: rejected because operators would perceive the control action as ignored or flaky.
