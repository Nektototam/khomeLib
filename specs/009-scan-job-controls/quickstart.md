# Quickstart: Scan Job Lifecycle Controls

**Feature**: 009-scan-job-controls

---

## Prerequisites

- `uv` available for backend commands
- Node.js 22+ for frontend commands
- Backend dependencies synced with `uv`
- Frontend dependencies installed
- Local PostgreSQL and Redis available (for lifecycle + worker flow)

---

## 1. Apply backend migrations

```bash
cd backend
uv run alembic upgrade head
```

Expected outcome:
- `scan_jobs` schema includes the lifecycle-control fields and expanded status domain.

---

## 2. Run targeted backend tests

```bash
cd backend
uv run pytest tests/test_admin_api.py tests/test_scan_worker.py -q
```

Expected outcome:
- admin API covers pause/cancel/resume/delete contracts;
- worker tests cover checkpoint acknowledgement and lifecycle transitions.

---

## 3. Run the full backend regression suite and lint

```bash
cd backend
uv run pytest -q
uv run ruff check .
```

Expected outcome:
- no regressions in existing scan, ingest, or admin endpoints.

---

## 4. Run frontend validation

```bash
cd frontend
npm run typecheck
npm run test
npm run build
```

Expected outcome:
- admin scan job types compile with new statuses/actions;
- integration smoke for the admin scan jobs flow passes;
- production build succeeds.

---

## 5. Start the local stack

Backend API:

```bash
cd backend
uv run uvicorn app.main:app --reload
```

Worker:

```bash
cd backend
uv run python -m app.worker --poll-timeout 1
```

Frontend:

```bash
cd frontend
npm run dev
```

---

## 6. Create a scan job

Open the admin UI and start a scan from a storage root.

Suggested route:

```text
http://localhost:3000/admin
```

Verify:
- the job appears in `/admin/scan-jobs`;
- the detail page opens under the same `job_id`;
- live refresh shows the current lifecycle state.

---

## 7. Validate pause and resume

From the scan job detail page:

1. pause a running job;
2. wait for the worker to acknowledge the request;
3. resume the same job.

Verify:
- the UI shows the accepted pause request before or while the worker is winding down;
- the job reaches `paused` and stops making noticeable progress;
- resume brings the **same** job back to `queued`/`running`;
- no new job row is created for the resume flow.

---

## 8. Validate cancel

Test both variants when practical:

- cancel a `queued` job;
- cancel a `running` job.

Verify:
- queued jobs become `cancelled` without ever entering active processing;
- running jobs show a pending cancel request until the worker checkpoint is reached;
- after acknowledgement, the job becomes terminal and no longer accumulates progress.

---

## 9. Validate delete semantics

From the list or detail view, delete a terminal job.

Verify:
- the job disappears from the standard `/admin/scan-jobs` history after refresh;
- the deleted job detail route no longer behaves like a normal active history item;
- already created catalog and ingest data remain intact.

---

## 10. Manual API spot checks (optional)

Pause a job:

```bash
curl -i -X POST "http://localhost:8000/api/v1/admin/scan-jobs/<JOB_ID>/pause"
```

Resume a job:

```bash
curl -i -X POST "http://localhost:8000/api/v1/admin/scan-jobs/<JOB_ID>/resume"
```

Cancel a job:

```bash
curl -i -X POST "http://localhost:8000/api/v1/admin/scan-jobs/<JOB_ID>/cancel"
```

Delete a terminal job:

```bash
curl -i -X DELETE "http://localhost:8000/api/v1/admin/scan-jobs/<JOB_ID>"
```

Verify:
- invalid transitions return a conflict response;
- detail/list behavior matches the contract after delete.
