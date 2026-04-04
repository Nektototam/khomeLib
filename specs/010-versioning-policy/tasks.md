# Tasks: Versioning policy implementation

**Input**: Design documents from `/specs/010-versioning-policy/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/version-json.schema.json`, `contracts/version-tasks.md`

**Tests**: Automated validation is required for this feature because the plan and quickstart explicitly call for pytest/Vitest coverage of manifest parsing, task workflows, GUI-visible version behavior, and release preflight checks.

**Organization**: Tasks are grouped by user story so each story can be implemented, validated, and demonstrated with clear release outcomes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: `US1`, `US2`, `US3`, `US4`, `US5`
- Every task references an exact file path

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Introduce the root version manifest and repository scaffolding needed for the feature

- [X] T001 Create the canonical root version manifest in `version.json`
- [X] T002 [P] Create the version workflow helper scaffold in `scripts/versioning/manage_version.py`
- [X] T003 [P] Create backend test coverage scaffold for version workflow in `backend/tests/test_versioning.py`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build shared manifest parsing, sync primitives, and task entry points that all user stories depend on

**⚠️ CRITICAL**: No user story work should begin until this phase is complete

- [X] T004 Implement `VersionManifest` parsing, SemVer validation, and surface descriptor loading in `scripts/versioning/manage_version.py`
- [X] T005 [P] Add manifest and SemVer validation tests in `backend/tests/test_versioning.py`
- [X] T006 Implement reusable product-version surface read/write helpers in `scripts/versioning/manage_version.py`
- [X] T007 [P] Add shared version access helpers in `backend/app/core/version.py` and `frontend/lib/app-version.ts`
- [X] T008 Wire the shared version helper entry point into `Taskfile.yml`

**Checkpoint**: The repository can load `version.json`, classify sync vs validate surfaces, and invoke shared version workflow primitives from `Taskfile.yml`

---

## Phase 3: User Story 1 - Управляемый продуктовый релиз (Priority: P1) 🎯 MVP

**Goal**: Release owner can run a single release-preflight flow that checks version consistency before backend/frontend quality gates

**Independent Test**: Run `task version:check` and `task release:check`; the release preflight must fail fast on version drift and continue only when version validation passes

### Tests for User Story 1

- [X] T009 [P] [US1] Add automated tests for `task version:check` behavior and release-preflight blocking in `backend/tests/test_versioning.py`

### Implementation for User Story 1

- [X] T010 [US1] Implement version consistency check and summary reporting in `scripts/versioning/manage_version.py`
- [X] T011 [US1] Integrate `task version:check` into `task release:check` in `Taskfile.yml`
- [X] T012 [US1] Update release-preflight documentation in `docs/versioning.md` and `README.md`

**Checkpoint**: Release owner can block a release candidate on version-policy failures from a single preflight entry point

---

## Phase 4: User Story 2 - Предсказуемые изменения контрактов (Priority: P1)

**Goal**: Developers can validate API, DB, parser, AI runtime, and infra-image version surfaces without auto-mutating them

**Independent Test**: Run `task version:check` against a repo state with intentionally modified API/DB/parser/AI/image surfaces and verify the report identifies pass/warn/fail outcomes without rewriting those surfaces

### Tests for User Story 2

- [X] T013 [P] [US2] Add validation tests for API namespace, Alembic, parser traceability, AI runtime, and pinned image surfaces in `backend/tests/test_versioning.py`

### Implementation for User Story 2

- [X] T014 [US2] Declare validation-only version surfaces in `version.json`
- [X] T015 [US2] Implement validation-only surface resolvers and report generation in `scripts/versioning/manage_version.py`
- [X] T016 [US2] Update versioning and architecture documentation in `docs/adr/0004-platform-baseline-and-versioning.md`, `docs/architecture.md`, and `docs/database.md`

**Checkpoint**: Public-contract and runtime-contract drift is reported explicitly without silent rewriting of sensitive release surfaces

---

## Phase 5: User Story 3 - Прозрачная эксплуатационная совместимость (Priority: P2)

**Goal**: Operators can inspect a single compatibility-oriented version report and backend-visible version metadata

**Independent Test**: Run `task version:show` and inspect backend health/root metadata to confirm product version and validated release surfaces are visible without opening source files

### Tests for User Story 3

- [X] T017 [P] [US3] Add tests for `task version:show` output and backend-visible version metadata in `backend/tests/test_versioning.py` and `backend/tests/test_health.py`

### Implementation for User Story 3

- [X] T018 [US3] Implement `task version:show` compatibility report rendering in `scripts/versioning/manage_version.py`
- [X] T019 [US3] Expose backend-visible product version in `backend/app/main.py`, `backend/app/api/routes/health.py`, and `backend/app/schemas/common.py`
- [X] T020 [US3] Update operator-facing workflow guidance in `specs/010-versioning-policy/quickstart.md` and `backend/README.md`

**Checkpoint**: Operators can inspect product version, backend-visible version metadata, and compatibility surfaces from supported runtime/reporting entry points

---

## Phase 6: User Story 4 - Видимая текущая версия в GUI (Priority: P2)

**Goal**: The GUI consistently displays the synced product version from the release manifest

**Independent Test**: Open the main frontend shell after syncing a product version and verify the visible badge matches the product version reported by the version workflow

### Tests for User Story 4

- [X] T021 [P] [US4] Add frontend tests for GUI-visible synced product version in `frontend/tests/unit/app-version.spec.ts`

### Implementation for User Story 4

- [X] T022 [US4] Sync frontend version metadata from the root manifest in `scripts/versioning/manage_version.py` and `frontend/package.json`
- [X] T023 [P] [US4] Update frontend version access logic in `frontend/lib/app-version.ts`
- [X] T024 [US4] Render the synced product version in `frontend/app/layout.tsx`

**Checkpoint**: GUI-visible version remains aligned with the product version managed by the version workflow

---

## Phase 7: User Story 5 - Управление версиями через task workflow (Priority: P2)

**Goal**: Developers can inspect, set, and validate product version changes through documented task commands instead of manual multi-file edits

**Independent Test**: Run `task version:show`, then `task version:set VERSION=<next-semver>`, then `task version:check`; product-version surfaces must update together, invalid versions must fail, and validation-only surfaces must remain unchanged

### Tests for User Story 5

- [X] T025 [P] [US5] Add automated tests for `task version:set` success paths, invalid SemVer rejection, and partial-sync failure handling in `backend/tests/test_versioning.py`

### Implementation for User Story 5

- [X] T026 [US5] Implement `task version:set` sync workflow and failure safeguards in `scripts/versioning/manage_version.py`
- [X] T027 [US5] Add `task version:show` and `task version:set` command wiring with usage text in `Taskfile.yml`
- [X] T028 [US5] Update developer-facing workflow documentation in `docs/versioning.md`, `README.md`, and `specs/010-versioning-policy/quickstart.md`

**Checkpoint**: Developers can manage product version changes from Taskfile commands without manual multi-file edits

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Final validation, contract alignment, and release-readiness cleanup

- [X] T029 [P] Refresh implementation-aligned contract details in `specs/010-versioning-policy/contracts/version-tasks.md` and `specs/010-versioning-policy/contracts/version-json.schema.json`
- [X] T030 Run backend version workflow validation in `backend/tests/test_versioning.py` and `backend/tests/test_health.py`
- [X] T031 Run frontend GUI version validation in `frontend/tests/unit/app-version.spec.ts`
- [X] T032 Run end-to-end release workflow smoke checks from `specs/010-versioning-policy/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — BLOCKS all user stories
- **User Story phases (Phase 3-7)**: Depend on Foundational completion
- **Polish (Phase 8)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Starts immediately after Foundational — establishes the release-preflight gate and MVP of the feature
- **User Story 2 (P1)**: Starts after Foundational — shares the same version-check infrastructure but remains independently testable
- **User Story 3 (P2)**: Starts after Foundational — reuses validation/reporting data from earlier phases but can be demonstrated as an operator-facing reporting slice
- **User Story 4 (P2)**: Starts after Foundational — depends only on product-version sync primitives, not on operator report rendering
- **User Story 5 (P2)**: Starts after Foundational — completes the developer-facing task workflow by adding controlled product-version updates

### Recommended Story Completion Order

1. **US1** — establish release-preflight enforcement
2. **US2** — add validation-only contract/runtime surface checking
3. **US3** — expose compatibility reporting for operators
4. **US4** — guarantee GUI-visible version alignment
5. **US5** — finalize developer version-management workflow

### Within Each User Story

- Tests should be added before or alongside implementation and must fail before the full story is considered complete
- Descriptor/config updates before validation logic that consumes them
- Validation/reporting logic before task wiring that exposes it publicly
- Sync logic before GUI or runtime metadata that depends on synchronized values

## Parallel Opportunities

- **Setup**: `T002` and `T003` can run in parallel after `T001`
- **Foundational**: `T005` and `T007` can run in parallel after `T004`
- **US1**: `T009` can run in parallel with documentation prep for `T012`, but `T011` should follow `T010`
- **US2**: `T013` can run in parallel with descriptor drafting in `T014`
- **US3**: `T017` can run in parallel with documentation updates in `T020`
- **US4**: `T021` and `T023` can run in parallel once `T022` defines the synced frontend surface
- **US5**: `T025` can run in parallel with workflow-doc drafting for `T028`
- **Polish**: `T029`, `T030`, and `T031` can be prepared independently before the final smoke pass in `T032`

---

## Parallel Example: User Story 1

```text
- T009 [US1] Add automated tests for `task version:check` behavior and release-preflight blocking in `backend/tests/test_versioning.py`
- T012 [US1] Update release-preflight documentation in `docs/versioning.md` and `README.md`
```

## Parallel Example: User Story 2

```text
- T013 [US2] Add validation tests for API namespace, Alembic, parser traceability, AI runtime, and pinned image surfaces in `backend/tests/test_versioning.py`
- T014 [US2] Declare validation-only version surfaces in `version.json`
```

## Parallel Example: User Story 3

```text
- T017 [US3] Add tests for `task version:show` output and backend-visible version metadata in `backend/tests/test_versioning.py` and `backend/tests/test_health.py`
- T020 [US3] Update operator-facing workflow guidance in `specs/010-versioning-policy/quickstart.md` and `backend/README.md`
```

## Parallel Example: User Story 4

```text
- T021 [US4] Add frontend tests for GUI-visible synced product version in `frontend/tests/unit/app-version.spec.ts`
- T023 [US4] Update frontend version access logic in `frontend/lib/app-version.ts`
```

## Parallel Example: User Story 5

```text
- T025 [US5] Add automated tests for `task version:set` success paths, invalid SemVer rejection, and partial-sync failure handling in `backend/tests/test_versioning.py`
- T028 [US5] Update developer-facing workflow documentation in `docs/versioning.md`, `README.md`, and `specs/010-versioning-policy/quickstart.md`
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: Run `task version:check` and `task release:check`
5. Demo the release-preflight gate as the first usable slice

### Incremental Delivery

1. Setup + Foundational create the manifest, sync primitives, and task entry points
2. Add **US1** to enforce release readiness
3. Add **US2** to validate contract/runtime surfaces without auto-rewrites
4. Add **US3** to expose operator-facing compatibility reporting
5. Add **US4** to guarantee GUI-visible version alignment
6. Add **US5** to complete the developer-facing version management workflow
7. Finish with cross-cutting validation and smoke checks

### Parallel Team Strategy

With multiple developers after Phase 2:

1. Developer A: US1 release-preflight enforcement
2. Developer B: US2 validation-only surfaces
3. Developer C: US4 GUI-visible version alignment
4. After US1/US2 foundations settle, another developer can complete US3 operator reporting and US5 version-set workflow

---

## Notes

- `sync` surfaces are limited to product-version surfaces derived from root `version.json`
- API namespace, Alembic state, parser/extractor version, AI runtime contract, and pinned image versions must remain validation-only
- `task release:check` remains the canonical release preflight entry point; version validation augments it rather than replacing it
- The feature should remove unmanaged writable version literals where product version is supposed to be derived
