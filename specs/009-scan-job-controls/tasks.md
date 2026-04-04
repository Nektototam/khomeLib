# Tasks: Scan Job Lifecycle Controls

**Input**: Design documents from `/specs/009-scan-job-controls/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/scan-job-lifecycle-api.md`

**Tests**: Backend admin/worker lifecycle tests and frontend admin scan-jobs integration smoke are required by the plan and quickstart.

**Organization**: Tasks are grouped by user story so each story can be implemented and validated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no unmet dependencies)
- **[Story]**: `US1`, `US2`, `US3`

## Phase 1: Setup (Shared Lifecycle Contract Surface)

**Purpose**: Prepare the shared backend/frontend contract surfaces for lifecycle-aware scan jobs.

- [X] T001 Extend lifecycle DTOs and control-request schemas in `backend/app/schemas/admin.py`
- [X] T002 [P] Extend lifecycle-aware scan job types in `frontend/lib/types/admin.ts`
- [X] T003 [P] Add scan job lifecycle mutation helpers in `frontend/lib/api/admin.ts`
- [X] T004 [P] Extend lifecycle status labels and styling in `frontend/components/admin/scan-job-status-badge.tsx`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Add the persisted lifecycle plumbing and worker checkpoints that block all user stories.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [X] T005 Create the lifecycle-control migration in `backend/alembic/versions/20260403_0009_scan_job_lifecycle_controls.py`
- [X] T006 Update persisted lifecycle fields and status constraints in `backend/app/models/scan_job.py`
- [X] T007 Implement archived-job filtering and shared transition guards in `backend/app/services/admin.py`
- [X] T008 Implement shared control-request polling and checkpoint helpers in `backend/app/services/ingestion.py`
- [X] T009 Implement lifecycle-aware worker checkpoint hooks in `backend/app/services/scan_worker.py`
- [X] T010 [P] Add lifecycle action query-parameter plumbing in `frontend/app/admin/scan-jobs/[id]/page.tsx`

**Checkpoint**: Persisted lifecycle state, shared guards, and worker checkpoint plumbing are ready for story work.

---

## Phase 3: User Story 1 - Остановить ненужный scan job (Priority: P1) 🎯 MVP

**Goal**: Operators can cancel queued or running scan jobs and see a clear terminal outcome without further work continuing in the background.

**Independent Test**: Cancel a queued job and a running job, then confirm the same job reaches a final `cancelled` state and no longer makes material progress.

### Tests for User Story 1 ⚠️

- [X] T011 [P] [US1] Add queued/running cancel API scenarios in `backend/tests/test_admin_api.py`
- [X] T012 [P] [US1] Add worker cancel-acknowledgement coverage in `backend/tests/test_scan_worker.py`
- [X] T013 [P] [US1] Add admin cancel flow coverage in `frontend/tests/integration/admin-scan-jobs.spec.ts`

### Implementation for User Story 1

- [X] T014 [US1] Add the cancel endpoint and HTTP conflict/not-found mapping in `backend/app/api/routes/admin.py`
- [X] T015 [US1] Implement queued/running cancel transitions and requested-action projection in `backend/app/services/admin.py`
- [X] T016 [US1] Finalize cancel-aware checkpoint exit and terminal cancel stats in `backend/app/services/ingestion.py`
- [X] T017 [US1] Add cancel action handling and redirect/revalidation flow in `frontend/app/admin/actions.ts`
- [X] T018 [US1] Add list-level cancel controls in `frontend/components/admin/scan-jobs-table.tsx`
- [X] T019 [US1] Add cancel confirmation and pending-cancel messaging in `frontend/components/admin/live-scan-job-detail.tsx`

**Checkpoint**: Operators can cancel unwanted scan jobs from the admin UI and validate the final state end to end.

---

## Phase 4: User Story 2 - Поставить scan job на паузу и позже возобновить (Priority: P1)

**Goal**: Operators can pause a running scan job, preserve a safe resume point, and continue the same job later.

**Independent Test**: Pause a running scan job, confirm progress stops after worker acknowledgement, then resume the same `job_id` and verify work continues without creating a new history entry.

### Tests for User Story 2 ⚠️

- [X] T020 [P] [US2] Add pause/resume API scenarios in `backend/tests/test_admin_api.py`
- [X] T021 [P] [US2] Add checkpoint/resume worker coverage in `backend/tests/test_scan_worker.py`
- [X] T022 [P] [US2] Add admin pause/resume flow coverage in `frontend/tests/integration/admin-scan-jobs.spec.ts`

### Implementation for User Story 2

- [X] T023 [US2] Add pause/resume endpoints and HTTP conflict/not-found mapping in `backend/app/api/routes/admin.py`
- [X] T024 [US2] Persist request payload, pause markers, and resume transitions in `backend/app/services/admin.py`
- [X] T025 [US2] Implement deterministic checkpoint save/restore and pause acknowledgement in `backend/app/services/ingestion.py`
- [X] T026 [US2] Requeue resumed jobs and apply resumed lifecycle handling in `backend/app/services/scan_worker.py`
- [X] T027 [US2] Add pause/resume action handling and redirect/revalidation flow in `frontend/app/admin/actions.ts`
- [X] T028 [US2] Add paused/cancelled filter options and lifecycle notices in `frontend/components/admin/live-scan-jobs-page.tsx`
- [X] T029 [US2] Add row-level pause/resume controls in `frontend/components/admin/scan-jobs-table.tsx`
- [X] T030 [US2] Add detail-level pause/resume controls and pending-action messaging in `frontend/components/admin/live-scan-job-detail.tsx`

**Checkpoint**: A paused scan job can be resumed under the same history entry with preserved operator context.

---

## Phase 5: User Story 3 - Очистить историю от неактуальных job (Priority: P2)

**Goal**: Operators can archive terminal scan jobs out of the standard history without deleting the catalog data those jobs produced.

**Independent Test**: Delete a terminal scan job from the admin UI and confirm it disappears from standard history while related ingest/catalog data remains available.

### Tests for User Story 3 ⚠️

- [X] T031 [P] [US3] Add archive/delete API coverage and hidden-history assertions in `backend/tests/test_admin_api.py`
- [X] T032 [P] [US3] Add terminal-job delete flow coverage in `frontend/tests/integration/admin-scan-jobs.spec.ts`

### Implementation for User Story 3

- [X] T033 [US3] Add the terminal-job delete endpoint and `204/409/404` mapping in `backend/app/api/routes/admin.py`
- [X] T034 [US3] Implement archive-from-history delete semantics for list/detail reads in `backend/app/services/admin.py`
- [X] T035 [US3] Add terminal-job delete action handling and redirect flow in `frontend/app/admin/actions.ts`
- [X] T036 [US3] Add terminal-only delete controls in `frontend/components/admin/scan-jobs-table.tsx`
- [X] T037 [US3] Add deleted-job success query handling in `frontend/app/admin/scan-jobs/page.tsx`
- [X] T038 [US3] Add deleted-history confirmation banners in `frontend/components/admin/live-scan-jobs-page.tsx`
- [X] T039 [US3] Add delete confirmation and archived-job messaging in `frontend/components/admin/live-scan-job-detail.tsx`

**Checkpoint**: Terminal jobs can be removed from the standard operator history without touching persisted ingest truth.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Validate the full slice, refresh feature status notes, and ensure the documented operator flow matches shipped behavior.

- [X] T040 [P] Run backend validation flow from `specs/009-scan-job-controls/quickstart.md` using `backend/tests/test_admin_api.py`, `backend/tests/test_scan_worker.py`, and `backend/app/**`
- [X] T041 [P] Run frontend validation flow from `specs/009-scan-job-controls/quickstart.md` using `frontend/tests/integration/admin-scan-jobs.spec.ts` and `frontend/package.json`
- [X] T042 Update implementation status notes in `specs/009-scan-job-controls/spec.md` and `specs/009-scan-job-controls/tasks.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — blocks all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational completion
- **User Story 2 (Phase 4)**: Depends on User Story 1 completion because pause/resume builds on the same cooperative lifecycle-control path
- **User Story 3 (Phase 5)**: Depends on Foundational completion and can proceed independently with terminal completed jobs, while also benefiting from cancelled jobs introduced in US1
- **Polish (Phase 6)**: Depends on all desired user stories being complete

### User Story Dependencies

- **US1 (P1)**: First MVP after persisted lifecycle plumbing is ready
- **US2 (P1)**: Builds on the lifecycle-control path established in US1 and extends it with checkpoints + same-job resume
- **US3 (P2)**: Builds on foundational archive semantics and standard-history filtering; it remains independently testable with completed jobs

### Within Each User Story

- Tests first, and verify they fail before implementation
- Backend route/service changes before frontend actions that depend on them
- Worker/ingestion checkpoint behavior before UI messaging that assumes acknowledgement timing
- Finish story validation before moving to the next checkpoint

### Parallel Opportunities

- `T002`, `T003`, and `T004` can run in parallel after `T001`
- `T011`, `T012`, and `T013` can run in parallel for US1
- `T020`, `T021`, and `T022` can run in parallel for US2
- `T031` and `T032` can run in parallel for US3
- `T040` and `T041` can run in parallel in the polish phase

---

## Parallel Example: User Story 1

```bash
# Write cancel-story tests in parallel:
Task: "Add queued/running cancel API scenarios in backend/tests/test_admin_api.py"
Task: "Add worker cancel-acknowledgement coverage in backend/tests/test_scan_worker.py"
Task: "Add admin cancel flow coverage in frontend/tests/integration/admin-scan-jobs.spec.ts"
```

---

## Parallel Example: User Story 2

```bash
# Lock down pause/resume behavior in parallel:
Task: "Add pause/resume API scenarios in backend/tests/test_admin_api.py"
Task: "Add checkpoint/resume worker coverage in backend/tests/test_scan_worker.py"
Task: "Add admin pause/resume flow coverage in frontend/tests/integration/admin-scan-jobs.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: Confirm queued/running cancel works through API, worker, and admin UI
5. Demo/deploy MVP if ready

### Incremental Delivery

1. Finish Setup + Foundational to stabilize the shared lifecycle contract
2. Deliver US1 for canceling unwanted jobs
3. Add US2 for pause/resume under the same job identity
4. Add US3 for archiving terminal jobs out of standard history
5. Finish with the validation flow from `quickstart.md`

### Parallel Team Strategy

With multiple developers after Phase 2:

1. Developer A: backend lifecycle routes/services/worker checkpoints
2. Developer B: admin UI actions, live detail, and table controls
3. Developer C: backend/frontend lifecycle regression coverage and polish validation

---

## Notes

- `[P]` tasks touch different files and can proceed without unmet dependencies
- Every task includes an exact file path for execution clarity
- The feature requires a database migration because lifecycle state expands beyond the current `queued/running/completed/error` constraint
- Keep delete scoped to history visibility only; do not turn it into catalog-data rollback
- Keep pause/resume bound to the same `scan_job.id`; do not create cloned replacement jobs on resume
