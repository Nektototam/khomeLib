# Tasks: Catalog frontend MVP

**Input**: Design documents from `/specs/002-catalog-frontend-mvp/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/catalog-frontend-api.yaml`

**Tests**: Feature spec requires a smoke scenario; backend contract additions should also be covered with automated tests.

**Organization**: Tasks are grouped by user story so each user story can be implemented and validated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: `US1`, `US2`, `US3`
- Every task references an exact file path

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare the frontend workspace and shared runtime config

- [x] T001 Create Next.js + TypeScript scaffold in `frontend/` (`package.json`, `tsconfig.json`, `next.config.*`, `app/`)
- [x] T002 [P] Update `frontend/README.md` with local setup expectations and backend API base URL
- [x] T003 [P] Create base app shell files in `frontend/app/layout.tsx`, `frontend/app/loading.tsx`, and `frontend/app/error.tsx`
- [x] T004 [P] Create shared UI state components in `frontend/components/ui/` for loading, empty, and error blocks

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build shared frontend contract/types and backend contract alignment needed by all stories

**⚠️ CRITICAL**: No user story work should begin until this phase is complete

- [x] T005 Create frontend DTO/type definitions in `frontend/lib/types/content-items.ts`
- [x] T006 [P] Create shared API fetch helpers in `frontend/lib/api/client.ts`
- [x] T007 [P] Create query-state helpers for `q`, `limit`, and `offset` in `frontend/lib/formatters/catalog-query.ts`
- [x] T008 Add backend support for simple `q` search in `backend/app/api/routes/content_items.py` and `backend/app/services/content_items.py`
- [x] T009 Add backend tests for `q` search + pagination in `backend/tests/test_content_items_api.py`

**Checkpoint**: Frontend and backend contracts are aligned for catalog list operations

---

## Phase 3: User Story 1 - Просмотр каталога в браузере (Priority: P1) 🎯 MVP

**Goal**: Anonymous user can browse the catalog, search by simple text query, and navigate with standard pagination

**Independent Test**: Open the home page, see catalog items, submit a simple `q` search, and move between pages without touching detail view

### Tests for User Story 1

- [x] T010 [P] [US1] Add frontend smoke/integration test for list rendering, search, and pagination in `frontend/tests/integration/catalog-list.spec.ts`

### Implementation for User Story 1

- [x] T011 [P] [US1] Implement `listContentItems` API wrapper in `frontend/lib/api/content-items.ts`
- [x] T012 [P] [US1] Create `CatalogSearchForm` in `frontend/components/catalog/catalog-search-form.tsx`
- [x] T013 [P] [US1] Create `CatalogPagination` in `frontend/components/catalog/catalog-pagination.tsx`
- [x] T014 [P] [US1] Create `CatalogCard` in `frontend/components/catalog/catalog-card.tsx`
- [x] T015 [US1] Create `CatalogList` composition component in `frontend/components/catalog/catalog-list.tsx`
- [x] T016 [US1] Implement catalog page with anonymous list/search/pagination in `frontend/app/page.tsx`

**Checkpoint**: User Story 1 is functional and independently demonstrable

---

## Phase 4: User Story 2 - Переход к карточке материала (Priority: P1)

**Goal**: User can open an item detail page and download available files

**Independent Test**: From a list item, open detail view, see metadata and files, and follow a download link for an available file

### Tests for User Story 2

- [x] T017 [P] [US2] Add backend test for `GET /api/v1/content-files/{contentFileId}/download` in `backend/tests/test_content_items_api.py`
- [x] T018 [P] [US2] Add frontend smoke/integration test for detail page and file download links in `frontend/tests/integration/content-item-detail.spec.ts`

### Implementation for User Story 2

- [x] T019 [US2] Add backend download route in `backend/app/api/routes/content_files.py`
- [x] T020 [US2] Register the new content-files router in `backend/app/api/router.py`
- [x] T021 [US2] Add backend file-resolution/download service helpers in `backend/app/services/content_files.py`
- [x] T022 [P] [US2] Implement `getContentItemDetail` and `getContentItemFiles` in `frontend/lib/api/content-items.ts`
- [x] T023 [P] [US2] Create `ContentItemFiles` component in `frontend/components/catalog/content-item-files.tsx`
- [x] T024 [P] [US2] Create `ContentItemDetail` component in `frontend/components/catalog/content-item-detail.tsx`
- [x] T025 [US2] Implement detail route in `frontend/app/items/[id]/page.tsx`

**Checkpoint**: User Stories 1 and 2 both work independently

---

## Phase 5: User Story 3 - Понимание готовности контента (Priority: P2)

**Goal**: User can understand text readiness for reader/AI directly from the detail page

**Independent Test**: Open a detail page and verify that text status renders correctly for both indexed and non-indexed items

### Tests for User Story 3

- [x] T026 [P] [US3] Add frontend smoke/integration test for text readiness rendering in `frontend/tests/integration/content-item-text-status.spec.ts`

### Implementation for User Story 3

- [x] T027 [US3] Implement `getContentItemTextStatus` in `frontend/lib/api/content-items.ts`
- [x] T028 [P] [US3] Create `ContentItemTextStatus` component in `frontend/components/catalog/content-item-text-status.tsx`
- [x] T029 [US3] Integrate text status into `frontend/app/items/[id]/page.tsx`

**Checkpoint**: All user stories are independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final documentation and validation

- [x] T030 [P] Refresh `specs/002-catalog-frontend-mvp/quickstart.md` if scaffold/runtime details changed during implementation
- [x] T031 Run backend tests relevant to catalog contracts in `backend/tests/test_content_items_api.py`
- [x] T032 Run frontend smoke checks and manual browse flow from `specs/002-catalog-frontend-mvp/quickstart.md`
- [x] T033 Update `specs/002-catalog-frontend-mvp/spec.md` status and acceptance checkboxes after validation

---

## Notes

- Keep the slice focused on browse/detail/download readiness; do not add `Read` launch here.
- Backend changes in this feature are enabling work required to satisfy frontend user stories.
- `npm run test` passes locally in `frontend/` for browser-level smoke coverage of list/detail/text readiness.
- `npm run typecheck` and `npm run build` passed locally in `frontend/`.
- Browser-level smoke coverage was completed against a populated local backend after bringing up containerized PostgreSQL/Redis and ingesting sample files.
