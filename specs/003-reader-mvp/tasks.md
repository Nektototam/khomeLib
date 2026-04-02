# Tasks: Reader MVP

**Input**: Design documents from `/specs/003-reader-mvp/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Tests**: Reader contract must be covered by backend integration tests plus one frontend smoke/integration path.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: `US1`, `US2`, `US3`

## Phase 1: Foundations

**Purpose**: Upgrade the backend reader contract and persisted-text access before UI wiring.

- [x] T001 Create reader DTO schemas in `backend/app/schemas/reader.py`
- [x] T002 [P] Add reader assembly helpers in `backend/app/services/reader.py`
- [x] T003 Update `backend/app/services/content_items.py` to load preferred `content_texts` alongside `text_chunks`
- [x] T004 Update `backend/app/api/routes/content_items.py` so `GET /api/v1/content-items/{id}/read` returns structured reader payload
- [x] T005 Add backend contract tests for ready/fallback/pending reader paths in `backend/tests/test_reader_api.py`

**Checkpoint**: Backend can describe a readable item using persisted text artifacts.

---

## Phase 2: User Story 1 - Открытие материала на чтение (Priority: P1)

**Goal**: User can open a catalog item in the browser and see readable content.

### Tests for User Story 1

- [x] T006 [P] [US1] Add frontend smoke/integration test for opening reader page in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 1

- [x] T007 [P] [US1] Add reader API wrapper in `frontend/lib/api/reader.ts`
- [x] T008 [P] [US1] Add reader DTO/types in `frontend/lib/types/reader.ts`
- [x] T009 [P] [US1] Add `Читать` entry point on detail page in `frontend/components/catalog/content-item-detail.tsx`
- [x] T010 [US1] Implement reader route in `frontend/app/items/[id]/read/page.tsx`
- [x] T011 [US1] Create readable content component in `frontend/components/reader/reader-view.tsx`

**Checkpoint**: A text-capable material opens in browser reader from catalog detail page.

---

## Phase 3: User Story 2 - Корректный выбор reader type (Priority: P1)

**Goal**: Backend decides how UI should open the item and exposes a clear contract.

### Tests for User Story 2

- [x] T012 [P] [US2] Extend backend tests for `fb2`, `epub`, and plain-text fallback mapping in `backend/tests/test_reader_api.py`

### Implementation for User Story 2

- [x] T013 [US2] Implement reader type + reader status mapping in `backend/app/services/reader.py`
- [x] T014 [US2] Surface status-aware empty/pending UI in `frontend/components/reader/reader-view.tsx`

**Checkpoint**: UI does not guess reader logic; backend contract is explicit.

---

## Phase 4: User Story 3 - Использование persisted text layer (Priority: P2)

**Goal**: Reader uses persisted text and exposes early locator seeds.

### Tests for User Story 3

- [x] T015 [P] [US3] Add backend test proving reader payload is backed by `content_texts` / `text_chunks` in `backend/tests/test_reader_api.py`

### Implementation for User Story 3

- [x] T016 [US3] Expose preferred `content_text` metadata and locator seeds from `backend/app/services/reader.py`
- [x] T017 [US3] Render locator/chunk metadata hooks in `frontend/components/reader/reader-view.tsx` without full navigation UI

**Checkpoint**: Reader contract is grounded in persisted text artifacts and extensible toward navigation.

---

## Phase 5: Polish & Validation

- [x] T018 Refresh local smoke instructions in `specs/003-reader-mvp/quickstart.md`
- [x] T019 Run backend reader tests in `backend/tests/test_reader_api.py`
- [x] T020 Run frontend checks in `frontend/` (`npm run test`, `npm run typecheck`, `npm run build`)
- [x] T021 Update `specs/003-reader-mvp/spec.md` validation notes after implementation

## Validation

- `uv run pytest tests/test_content_items_api.py tests/test_reader_api.py` ✅
- `npm run test` ✅
- `npm run typecheck` ✅
- `npm run build` ✅

## Notes

- Keep MVP reader text-centric; avoid annotations, bookmarks, and progress sync in this slice.
- Prefer truthful `pending` / `unavailable` states over hidden fallbacks.
- Reuse the existing `/read` endpoint shape when possible to minimize churn.
