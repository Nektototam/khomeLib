# Tasks: Backend Runtime Hardening, Readiness, and Observability

**Input**: Design documents from `/specs/017-backend-runtime-hardening/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/`

**Tests**: This slice requires regression coverage for health endpoints, representative logging/correlation behavior, and runtime hardening assumptions for admin/worker paths.

**Organization**: Tasks are grouped by user story so the team can first fix health semantics, then add observability context, then finish runtime hardening and docs.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Runtime Policy Alignment)

**Purpose**: Freeze the intended readiness semantics and observability boundaries before code changes begin.

- [ ] T001 Define baseline runtime readiness policy and optional-dependency stance in `specs/017-backend-runtime-hardening/plan.md`
- [ ] T002 [P] Identify representative log-producing request paths and worker paths to use as observability regression targets in `backend/tests/`

**Checkpoint**: The team agrees on what “ready” means and what correlation context is worth carrying.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Prepare health/logging extension points before endpoint and runtime behavior changes.

**⚠️ CRITICAL**: No user-story rollout should start until this phase is complete.

- [ ] T003 Add lightweight health-check helper surfaces for DB/Redis probing in `backend/app/services/` or `backend/app/core/`
- [ ] T004 [P] Add request-correlation context plumbing in `backend/app/main.py` and `backend/app/core/logging.py`
- [ ] T005 [P] Extend runtime docs placeholders in `backend/README.md` and/or `infra/README.md` for readiness/auth/logging policy

**Checkpoint**: Shared helpers for readiness and correlation exist.

---

## Phase 3: User Story 1 - Понимать, готов ли backend реально обслуживать запросы (Priority: P1) 🎯 MVP

**Goal**: Differentiate liveness and readiness with dependency-aware readiness checks.

**Independent Test**: Readiness distinguishes healthy dependencies from degraded runtime while liveness remains lightweight.

### Tests for User Story 1

- [ ] T006 [P] [US1] Add readiness/liveness regression coverage in `backend/tests/test_health.py`

### Implementation for User Story 1

- [ ] T007 [US1] Update `backend/app/api/routes/health.py` to provide differentiated liveness and readiness behavior
- [ ] T008 [US1] Wire dependency-aware readiness checks into `backend/app/main.py` and supporting helper modules
- [ ] T009 [US1] Add machine-readable readiness diagnostics to the health response schema in `backend/app/schemas/common.py` if needed

**Checkpoint**: Health endpoints now reflect real runtime readiness semantics.

---

## Phase 4: User Story 2 - Трассировать запросы и фоновые job’ы через логи (Priority: P1)

**Goal**: Add correlation-aware logging for representative HTTP and worker flows.

**Independent Test**: Representative request and scan-job flows include stable correlation context in logs.

### Tests for User Story 2

- [ ] T010 [P] [US2] Add or extend logging configuration tests in `backend/tests/test_logging_config.py`
- [ ] T011 [P] [US2] Add representative worker/request observability assertions in `backend/tests/test_scan_worker.py` and/or selected API tests where practical

### Implementation for User Story 2

- [ ] T012 [US2] Extend logging format/context handling in `backend/app/core/logging.py`
- [ ] T013 [US2] Add request correlation middleware or equivalent request-context propagation in `backend/app/main.py`
- [ ] T014 [US2] Extend representative admin/worker logging to include request/job correlation context in `backend/app/services/scan_worker.py`, `backend/app/services/admin.py`, and adjacent runtime services

**Checkpoint**: Operators can correlate representative HTTP and worker events without reading raw code.

---

## Phase 5: User Story 3 - Усилить operational posture для admin и worker runtime (Priority: P2)

**Goal**: Clarify auth/runtime policy and reduce obvious operational footguns for admin and worker paths.

**Independent Test**: Representative admin/runtime docs and endpoint contracts reflect bounded, operator-readable hardening rules.

### Tests for User Story 3

- [ ] T015 [P] [US3] Add or refresh representative admin/runtime contract tests in `backend/tests/test_admin_api.py` and related backend tests as needed

### Implementation for User Story 3

- [ ] T016 [US3] Clarify admin auth fallback policy and configuration semantics in `backend/app/core/auth.py`, `backend/app/core/config.py`, and `backend/README.md`
- [ ] T017 [US3] Verify and tighten bounded contracts on representative admin/runtime endpoints in `backend/app/api/routes/admin.py` and other relevant route modules
- [ ] T018 [US3] Document degraded-runtime and worker-diagnostics operator guidance in `backend/README.md` and `infra/README.md`

**Checkpoint**: Runtime hardening is visible in both code and operator docs.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final validation and handoff for the runtime hardening slice.

- [ ] T019 [P] Run the final backend validation suite and capture runtime-hardening outcomes in `specs/017-backend-runtime-hardening/plan.md`
- [ ] T020 [P] Summarize adopted readiness/correlation/auth policy in the final docs and handoff notes
- [ ] T021 [P] Verify correlation-aware logging excludes request bodies, content excerpts, secrets, and other non-whitelisted payloads in the representative scope
- [ ] T022 [P] Verify this slice introduces no mandatory external telemetry or tracing dependency for the baseline runtime

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — starts immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks all user-story work.
- **Phase 3–5: User Stories** — all depend on Phase 2.
- **Phase 6: Polish** — depends on the intended runtime slices being complete.

### User Story Dependencies

- **US1 (P1)** — should land first because meaningful readiness is the most immediate operational win.
- **US2 (P1)** — should follow once health semantics are defined and shared runtime helpers exist.
- **US3 (P2)** — can overlap partially but should finalize after readiness/logging behavior is stable.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1**
4. Deliver **US2**
5. Deliver **US3**
6. Finish Polish

---

## Parallel Opportunities

- `T003`, `T004`, and `T005` can proceed in parallel after readiness policy is frozen.
- `T010` and `T011` can run in parallel across logging and worker-focused test files.
- `T016`, `T017`, and `T018` can be split across config/routes/docs once observability foundations are stable.

---

## Implementation Strategy

### MVP First (US1 only)

1. Freeze readiness policy
2. Add dependency-aware readiness checks
3. Keep liveness lightweight
4. Validate degraded and healthy health scenarios

### Incremental Delivery

1. Readiness semantics
2. Correlation-aware logging
3. Admin/runtime hardening and docs
4. Final validation and operator handoff

### Parallel Team Strategy

1. One developer implements readiness helpers and tests
2. One developer prepares logging/correlation infrastructure
3. Rejoin for admin/runtime policy and documentation cleanup

---

## Notes

- This slice explicitly avoids a heavyweight telemetry platform rollout.
- The most valuable first increment is **US1 only**: meaningful readiness semantics.
- Correlation logging should prefer identifiers and runtime metadata, not raw request bodies or content excerpts.
