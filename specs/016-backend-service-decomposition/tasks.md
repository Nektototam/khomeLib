# Tasks: Backend Service Decomposition and Transaction Boundary Cleanup

**Input**: Design documents from `/specs/016-backend-service-decomposition/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/`

**Tests**: This slice requires regression coverage for scan jobs, worker lifecycle, ingestion behavior, and representative transaction/rollback semantics.

**Organization**: Tasks are grouped by user story so the team can first decompose the most operationally critical domain (`scan_jobs`), then split ingestion, then clarify transaction boundaries.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Shared Refactor Boundary)

**Purpose**: Freeze the decomposition target and compatibility approach before moving code.

- [ ] T001 Define target subpackage layout and compatibility strategy in `specs/016-backend-service-decomposition/plan.md`
- [ ] T002 [P] Identify representative regression suites for scan jobs, worker, ingestion, and transaction-sensitive paths in `backend/tests/`

**Checkpoint**: The team agrees on which modules move first and which old imports remain temporarily supported.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Prepare package scaffolding and shared helper boundaries before moving business logic.

**⚠️ CRITICAL**: No large function moves should start until this phase is complete.

- [ ] T003 Create `backend/app/services/scan_jobs/` package scaffolding with `__init__.py`, `dto.py`, `queries.py`, `lifecycle.py`, and `reconciliation.py`
- [ ] T004 [P] Create `backend/app/services/ingestion/` package scaffolding with `__init__.py`, `discovery.py`, `archive.py`, `extractors.py`, `checkpoints.py`, `progress.py`, and `upsert.py`
- [ ] T005 [P] Add optional lightweight transaction utility or explicit policy surface in `backend/app/core/transactions.py` and/or adjacent docs/comments

**Checkpoint**: Structural targets exist and can receive logic incrementally.

---

## Phase 3: User Story 1 - Понимать lifecycle scan jobs через меньшие и более явные модули (Priority: P1) 🎯 MVP

**Goal**: Split scan-job logic into smaller modules without changing API or worker behavior.

**Independent Test**: Existing scan-job API and worker tests pass after lifecycle, reconciliation, query, and DTO concerns are moved into `scan_jobs/` submodules.

### Tests for User Story 1

- [ ] T006 [P] [US1] Add/refresh representative regression coverage for enqueue/list/get/pause/cancel/resume/archive flows in `backend/tests/test_admin_api.py` and `backend/tests/test_scan_worker.py`

### Implementation for User Story 1

- [ ] T007 [US1] Move scan-job DTO/query helpers from `backend/app/services/admin.py` into `backend/app/services/scan_jobs/dto.py` and `backend/app/services/scan_jobs/queries.py`
- [ ] T008 [US1] Move lifecycle operations (`enqueue`, `resume`, `pause`, `cancel`, `archive`) into `backend/app/services/scan_jobs/lifecycle.py`
- [ ] T009 [US1] Move stale/orphan/duplicate/control reconciliation into `backend/app/services/scan_jobs/reconciliation.py`
- [ ] T010 [US1] Reduce `backend/app/services/admin.py` to a thin compatibility/coordinator layer importing from the new submodules

**Checkpoint**: Scan-job logic is navigable through dedicated modules and behavior remains unchanged.

---

## Phase 4: User Story 2 - Поддерживать ingestion код по отдельным зонам ответственности (Priority: P1)

**Goal**: Split ingestion into coherent modules for discovery, archive handling, extractors, progress/checkpoints, and upsert logic.

**Independent Test**: Existing ingestion and scan worker tests remain green after moving logic into `services/ingestion/` submodules.

### Tests for User Story 2

- [ ] T011 [P] [US2] Refresh representative ingestion regression coverage in `backend/tests/test_ingestion_metadata.py`, `backend/tests/test_ingestion_text.py`, and `backend/tests/test_scan_worker.py`

### Implementation for User Story 2

- [ ] T012 [US2] Move file and archive discovery logic into `backend/app/services/ingestion/discovery.py` and `backend/app/services/ingestion/archive.py`
- [ ] T013 [US2] Move metadata/text extraction helpers into `backend/app/services/ingestion/extractors.py`
- [ ] T014 [US2] Move checkpoint/heartbeat/progress persistence into `backend/app/services/ingestion/checkpoints.py` and `backend/app/services/ingestion/progress.py`
- [ ] T015 [US2] Move upsert/missing-file reconciliation helpers into `backend/app/services/ingestion/upsert.py`
- [ ] T016 [US2] Reduce `backend/app/services/ingestion.py` to a thin compatibility/coordinator module importing from the new submodules

**Checkpoint**: Ingestion logic is split by responsibility while preserving runtime semantics.

---

## Phase 5: User Story 3 - Ясно видеть, где проходят транзакционные границы (Priority: P2)

**Goal**: Make transaction/rollback expectations explicit for representative service use-cases.

**Independent Test**: Representative transaction-sensitive tests confirm stable rollback/commit semantics after the policy/helper cleanup.

### Tests for User Story 3

- [ ] T017 [P] [US3] Add or refresh transaction-sensitive regression coverage for representative paths in `backend/tests/test_auth_api.py`, `backend/tests/test_admin_api.py`, and/or other relevant backend tests

### Implementation for User Story 3

- [ ] T018 [US3] Clarify transaction boundaries for auth/session flows in `backend/app/services/auth.py`
- [ ] T019 [US3] Clarify transaction boundaries for scan-job lifecycle and worker execution in `backend/app/services/scan_jobs/lifecycle.py`, `backend/app/services/scan_worker.py`, and optional `backend/app/core/transactions.py`
- [ ] T020 [US3] Clarify transaction boundaries for one additional representative write-heavy service path such as `backend/app/services/content_exports.py` or `backend/app/services/personal_content.py`
- [ ] T021 [US3] Document the adopted transaction policy in inline comments and/or `specs/016-backend-service-decomposition/plan.md`

**Checkpoint**: Transaction semantics are explicit on the most important orchestration paths.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final cleanup, import normalization, and validation after the structural move.

- [ ] T022 [P] Clean compatibility imports and organize module exports in `backend/app/services/__init__.py`, `backend/app/services/scan_jobs/__init__.py`, and `backend/app/services/ingestion/__init__.py`
- [ ] T023 [P] Run the full backend validation suite and record structural-refactor outcomes in `specs/016-backend-service-decomposition/plan.md`
- [ ] T024 [P] Verify this slice introduces no new queue, runtime framework, or storage model beyond the documented module split and transaction-policy cleanup

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — starts immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks function relocation.
- **Phase 3–5: User Stories** — all depend on Phase 2.
- **Phase 6: Polish** — depends on the intended refactor slices being complete.

### User Story Dependencies

- **US1 (P1)** — should land first because scan-job complexity is the highest immediate maintenance risk.
- **US2 (P1)** — should follow once scan-job patterns and compatibility facades are proven safe.
- **US3 (P2)** — can overlap partially but should finalize after the main module moves reveal the new orchestration boundaries.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1**
4. Deliver **US2**
5. Deliver **US3**
6. Finish Polish

---

## Parallel Opportunities

- `T003`, `T004`, and `T005` can proceed in parallel once the target package layout is agreed.
- `T011` can be prepared in parallel while the team stages ingestion module moves.
- `T018`, `T019`, and `T020` can be split across different service paths after the transaction policy approach is fixed.

---

## Implementation Strategy

### MVP First (US1 only)

1. Create subpackage scaffolding
2. Move scan-job logic into dedicated modules
3. Keep `services/admin.py` as a thin compatibility layer
4. Validate admin API + worker suites before touching ingestion

### Incremental Delivery

1. Scan-job decomposition
2. Ingestion decomposition
3. Transaction-boundary clarification
4. Final import cleanup and validation

### Parallel Team Strategy

1. One developer focuses on `scan_jobs/`
2. One developer prepares `ingestion/` scaffolding and regression tests
3. Rejoin for transaction policy cleanup once the new module boundaries are stable

---

## Notes

- This slice should optimize for safer navigation and maintenance, not for architectural cleverness.
- Thin compatibility wrappers are a feature, not a failure, if they reduce risk during the transition.
- The recommended MVP is **US1 only**, because scan-job service decomposition yields the highest immediate payoff.
