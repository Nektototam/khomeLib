# Tasks: Backend Baseline Stabilization and API Contract Hardening

**Input**: Design documents from `/specs/015-backend-baseline-api-hardening/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/`

**Tests**: This slice explicitly requires backend validation coverage for versioning baseline, pagination validation, structured error responses, and route dependency cleanup safety.

**Organization**: Tasks are grouped by user story so the team can stabilize the baseline first, then deliver API contract improvements incrementally.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Shared Baseline)

**Purpose**: Confirm the failing validation surfaces and prepare the shared API contract touchpoints.

- [ ] T001 Capture and align agreed backend validation commands in `backend/README.md` and, if needed, `specs/015-backend-baseline-api-hardening/plan.md`
- [ ] T002 [P] Add/confirm representative regression coverage targets for versioning, pagination, and structured errors in `backend/tests/test_versioning.py` and selected route test files

**Checkpoint**: The team agrees on the exact validation commands and target route scope for this slice.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Restore a trustworthy baseline before route-level contract work starts.

**⚠️ CRITICAL**: No route/API cleanup should begin until this phase is complete.

- [ ] T003 Fix outdated backend versioning expectations in `backend/tests/test_versioning.py`
- [ ] T004 [P] Resolve lint drift or codify explicit lint scope in `backend/pyproject.toml`, affected `backend/app/**` files, and/or migration policy docs
- [ ] T005 [P] Normalize shared API contract primitives in `backend/app/schemas/common.py`

**Checkpoint**: Backend validation baseline is green or intentionally scoped with explicit policy.

---

## Phase 3: User Story 1 - Работать от зелёного baseline перед следующими рефакторами (Priority: P1) 🎯 MVP

**Goal**: Give the team a reproducible green backend baseline before deeper structural work begins.

**Independent Test**: Run the agreed backend validation commands and verify they pass on the intended scope without stale version-related failures.

### Tests for User Story 1

- [ ] T006 [P] [US1] Add/update regression assertions for canonical version policy and validation command expectations in `backend/tests/test_versioning.py`

### Implementation for User Story 1

- [ ] T007 [US1] Update version-related helper expectations in `backend/app/core/version.py` tests and any accompanying docs if needed
- [ ] T008 [US1] Clean remaining lint issues in the initial agreed scope across `backend/app/**` and any explicitly included migration files
- [ ] T009 [US1] Document the green backend validation baseline in `backend/README.md`

**Checkpoint**: Backend validation is reproducible and trustworthy.

---

## Phase 4: User Story 2 - Получать более строгий и единообразный HTTP-контракт (Priority: P1)

**Goal**: Introduce bounded pagination and structured error responses for representative endpoints without changing domain behavior.

**Independent Test**: Hit representative list and error endpoints and verify bounded pagination plus stable structured error payloads.

### Tests for User Story 2

- [ ] T010 [P] [US2] Add pagination validation coverage for representative list endpoints in `backend/tests/test_admin_api.py`, `backend/tests/test_content_items_api.py`, and/or `backend/tests/test_storage_roots_api.py`
- [ ] T011 [P] [US2] Add structured error response coverage for representative not-found/conflict paths in selected backend route tests

### Implementation for User Story 2

- [ ] T012 [US2] Introduce a reusable bounded pagination contract in `backend/app/schemas/common.py`
- [ ] T013 [US2] Adopt the shared pagination contract in representative list endpoints in `backend/app/api/routes/admin.py`, `backend/app/api/routes/content_items.py`, and `backend/app/api/routes/storage_roots.py`
- [ ] T014 [US2] Introduce representative structured error mapping using `ErrorResponse` in `backend/app/main.py` and/or selected route modules

**Checkpoint**: Pagination and representative error responses are consistent across the selected initial endpoint scope.

---

## Phase 5: User Story 3 - Использовать строгие route dependencies без ложного `None` (Priority: P2)

**Goal**: Make route dependency signatures honest and uniform without changing endpoint behavior.

**Independent Test**: Existing API tests and dependency overrides continue to work after signature cleanup.

### Tests for User Story 3

- [ ] T015 [P] [US3] Run/update route smoke coverage through existing tests in `backend/tests/conftest.py` plus representative route test files

### Implementation for User Story 3

- [ ] T016 [US3] Remove nullable-default dependency signatures from `backend/app/api/routes/admin.py`, `backend/app/api/routes/auth.py`, and `backend/app/api/routes/content_items.py`
- [ ] T017 [P] [US3] Remove the same dependency-signature pattern from `backend/app/api/routes/content_files.py`, `backend/app/api/routes/me.py`, `backend/app/api/routes/opds.py`, `backend/app/api/routes/search.py`, and `backend/app/api/routes/storage_roots.py`
- [ ] T018 [US3] Verify compatibility of dependency overrides and route typing in `backend/tests/conftest.py`

**Checkpoint**: Route handlers use honest dependency signatures and remain test-compatible.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Finish documentation and final validation for the baseline/API cleanup slice.

- [ ] T019 [P] Record final validation commands and slice outcomes in `specs/015-backend-baseline-api-hardening/plan.md` and `backend/README.md`
- [ ] T020 Run the final backend validation suite and capture the outcome for handoff
- [ ] T021 [P] Verify this slice adds no new Alembic migration, DB schema change, or domain-behavior rewrite beyond the documented API-contract cleanup

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — starts immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks all user story work.
- **Phase 3–5: User Stories** — all depend on Phase 2.
- **Phase 6: Polish** — depends on the intended user stories being complete.

### User Story Dependencies

- **US1 (P1)** — must land first because it restores the trustworthy baseline.
- **US2 (P1)** — should begin after US1 because contract cleanup is safer on a green baseline.
- **US3 (P2)** — can proceed after US1 and alongside/after US2 because it is largely mechanical route cleanup.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1**
4. Deliver **US2**
5. Deliver **US3**
6. Finish Polish

---

## Parallel Opportunities

- `T004` and `T005` can run in parallel after the exact validation scope is agreed.
- `T010` and `T011` can run in parallel on different test files.
- `T016` and `T017` can run in parallel because they target different route modules after the signature pattern is frozen.

---

## Implementation Strategy

### MVP First (US1 only)

1. Restore green tests and lint discipline
2. Document the agreed validation baseline
3. Use that baseline as the entry point for all following refactor specs

### Incremental Delivery

1. Baseline stabilization
2. Pagination + structured errors
3. DI signature cleanup
4. Final validation and documentation

### Parallel Team Strategy

1. One developer stabilizes versioning/lint baseline
2. One developer prepares pagination/error contract tests
3. Rejoin for route-wide mechanical DI cleanup once the contract pattern is settled

---

## Notes

- This slice is intentionally preparatory and should resist scope creep into transaction policy or service decomposition.
- If lint scope must be narrowed temporarily, the decision must be explicit and documented instead of remaining tribal knowledge.
- The recommended MVP is **US1 only**, because later slices become safer once the backend baseline is green and reproducible.
