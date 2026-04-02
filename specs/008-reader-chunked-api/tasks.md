# Tasks: Reader Chunked API

**Input**: Design documents from `/specs/008-reader-chunked-api/`  
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/reader-api.md`

**Tests**: Backend reader contract tests and frontend reader smoke/integration tests are required by the spec.

**Organization**: Tasks are grouped by user story so each story can be implemented and validated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no unmet dependencies)
- **[Story]**: `US1`, `US2`, `US3`

## Phase 1: Setup (Shared Contract Surface)

**Purpose**: Prepare the shared reader contract surfaces that both backend and frontend depend on.

- [x] T001 Add `ReaderChunkPageDto` and paginated descriptor fields in `backend/app/schemas/reader.py`
- [x] T002 [P] Add chunked reader types and paginated descriptor fields in `frontend/lib/types/reader.ts`
- [x] T003 [P] Extend chunked reader request parameters in `frontend/lib/api/reader.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Add the shared plumbing that blocks every user story until complete.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [x] T004 Add validated `chunk_offset` and `chunk_limit` query parameters to `backend/app/api/routes/content_items.py`
- [x] T005 Implement shared chunk-page selection and page-scoped locator filtering helpers in `backend/app/services/reader.py`
- [x] T006 Update `frontend/app/items/[id]/read/page.tsx` to accept `searchParams` and pass `chunk_offset` / `chunk_limit` to `frontend/lib/api/reader.ts`

**Checkpoint**: The reader contract and route plumbing are ready for story work.

---

## Phase 3: User Story 1 - Открытие chunked reader page (Priority: P1) 🎯 MVP

**Goal**: Reader-capable items open in the browser as a bounded page of persisted chunks instead of one huge `content.text` blob.

**Independent Test**: Open `/items/{id}/read?chunk_offset=0&chunk_limit=20` for a chunked item and confirm the API returns `chunks[]` + `total_chunks`, while the UI renders the first page and its page-scoped locator metadata.

### Tests for User Story 1 ⚠️

- [x] T007 [P] [US1] Add backend chunked happy-path contract coverage in `backend/tests/test_reader_api.py`
- [x] T008 [P] [US1] Add frontend smoke coverage for first-page chunk rendering in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 1

- [x] T009 [US1] Implement `build_reader_descriptor_paginated()` and chunk DTO mapping in `backend/app/services/reader.py`
- [x] T010 [US1] Render `chunks[]`, `total_chunks`, and page-scoped `locator_seeds` in `frontend/components/reader/reader-view.tsx`
- [x] T011 [US1] Wire first-page chunked reader loading in `frontend/app/items/[id]/read/page.tsx`

**Checkpoint**: A chunked item opens on its first reader page and is testable end to end.

---

## Phase 4: User Story 2 - Навигация по страницам чанков (Priority: P2)

**Goal**: The browser reader lets the user move between chunk pages and preserves the current page in URL-driven state.

**Independent Test**: Starting from a chunked reader page, the user can move to the next/previous page, refresh the route, and land back on the same page using `chunk_offset` in the URL.

### Tests for User Story 2 ⚠️

- [x] T012 [P] [US2] Extend frontend pagination coverage for prev/next navigation and URL state in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 2

- [x] T013 [US2] Add prev/next pagination controls and offset-based navigation in `frontend/components/reader/reader-view.tsx`
- [x] T014 [US2] Persist and restore per-item reader position via URL + `localStorage` sync in `frontend/components/reader/reader-view.tsx`
- [x] T015 [US2] Normalize `chunk_offset` / `chunk_limit` defaults and forwarding logic in `frontend/app/items/[id]/read/page.tsx`

**Checkpoint**: Reader pagination works in-browser and survives reload/navigation.

---

## Phase 5: User Story 3 - Совместимость fallback и edge cases (Priority: P2)

**Goal**: Non-chunked items continue to work through `content` fallback, while pagination edge cases behave predictably.

**Independent Test**: A text-only fallback item still renders through `content`, `chunk_offset < 0` returns `422`, and `chunk_offset >= total_chunks` returns `200` with empty `chunks[]` and disabled forward navigation in the UI.

### Tests for User Story 3 ⚠️

- [x] T016 [P] [US3] Add backend tests for fallback-without-chunks and pagination edge cases in `backend/tests/test_reader_api.py`
- [x] T017 [P] [US3] Add frontend smoke coverage for `content` fallback and empty-page behavior in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 3

- [x] T018 [US3] Finalize fallback/full-text branch, empty-page handling, and page-scoped seed behavior in `backend/app/services/reader.py`
- [x] T019 [US3] Update fallback rendering and disabled navigation states in `frontend/components/reader/reader-view.tsx`

**Checkpoint**: Chunked and non-chunked reader modes both behave correctly and edge cases are locked down.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Validate the whole slice, refresh feature status, and ensure docs match shipped behavior.

- [x] T020 [P] Run backend validation flow from `specs/008-reader-chunked-api/quickstart.md` using `backend/tests/test_reader_api.py`, `backend/tests/`, and `backend/app/**`
- [x] T021 [P] Run frontend validation flow from `specs/008-reader-chunked-api/quickstart.md` using `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/package.json`
- [x] T022 Update implementation status notes in `specs/008-reader-chunked-api/spec.md` and `specs/008-reader-chunked-api/tasks.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — blocks all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational completion
- **User Story 2 (Phase 4)**: Depends on User Story 1 completion
- **User Story 3 (Phase 5)**: Depends on User Story 1 completion
- **Polish (Phase 6)**: Depends on all desired user stories being complete

### User Story Dependencies

- **US1 (P1)**: First deliverable MVP after foundational route/schema plumbing
- **US2 (P2)**: Builds on the chunked contract and UI introduced in US1
- **US3 (P2)**: Builds on the chunked contract from US1 and finalizes compatibility/edge behavior

### Within Each User Story

- Tests first, and verify they fail before implementation
- Backend contract/service changes before UI behaviors that depend on them
- Route/page wiring before browser interaction polish
- Finish story validation before moving on to the next checkpoint

### Parallel Opportunities

- `T002` and `T003` can run in parallel after `T001`
- `T007` and `T008` can run in parallel for US1
- `T016` and `T017` can run in parallel for US3
- `T020` and `T021` can run in parallel in the polish phase

---

## Parallel Example: User Story 1

```bash
# Write story-1 tests in parallel:
Task: "Add backend chunked happy-path contract coverage in backend/tests/test_reader_api.py"
Task: "Add frontend smoke coverage for first-page chunk rendering in frontend/tests/integration/content-item-reader.spec.ts"
```

---

## Parallel Example: User Story 3

```bash
# Lock down compatibility and edge cases in parallel:
Task: "Add backend tests for fallback-without-chunks and pagination edge cases in backend/tests/test_reader_api.py"
Task: "Add frontend smoke coverage for content fallback and empty-page behavior in frontend/tests/integration/content-item-reader.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: Confirm a chunked item opens on the first page in browser and through the API
5. Demo/deploy MVP if ready

### Incremental Delivery

1. Finish Setup + Foundational to stabilize the shared contract
2. Deliver US1 for first-page chunked reading
3. Add US2 for page navigation and restoration
4. Add US3 for fallback compatibility and validation edge cases
5. Finish with the polish validation flow from `quickstart.md`

### Parallel Team Strategy

With multiple developers after Phase 2:

1. Developer A: US1 backend/service delivery
2. Developer B: US1 frontend rendering and then US2 navigation
3. Developer C: US3 backend/frontend compatibility tests and edge cases after US1 lands

---

## Notes

- `[P]` tasks touch different files and can proceed without unmet dependencies
- Every task includes an exact file path for execution clarity
- No new database schema or migration work is required for this feature
- Keep chunked mode on persisted `text_chunks`; do not reintroduce request-time full-text reconstruction for the common path
