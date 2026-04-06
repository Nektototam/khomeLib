# Tasks: Reader Export Conversion

**Input**: Design documents from `/specs/014-reader-export-conversion/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`

**Tests**: This feature explicitly requires backend and frontend automated checks for original download fallback, supported export happy path, unsupported export handling, and cache-reuse behavior.

**Organization**: Tasks are grouped by user story so each slice can be implemented, tested, and demonstrated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare conversion-specific test surfaces and DTO placeholders before changing runtime behavior.

- [ ] T001 Seed export-focused backend and frontend regression scaffolds in `backend/tests/test_download_exports_api.py` and `frontend/tests/integration/content-item-detail.spec.ts`
- [ ] T002 [P] Add shared download-offer and export-response DTO placeholders in `backend/app/schemas/content_files.py`, `backend/app/schemas/content_items.py`, `frontend/lib/types/content-items.ts`, and `frontend/lib/api/content-items.ts`

**Checkpoint**: Regression surfaces and response placeholders exist for the export/download slice.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build the shared persistence, configuration, and service foundation that every export story depends on.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [ ] T003 Create `ContentFileExportArtifact` persistence model and Alembic migration in `backend/app/models/content_file_export.py` and `backend/alembic/versions/`
- [ ] T004 [P] Add runtime settings and backend/container toolchain configuration for `ebook-convert`, export cache root, and conversion timeout in `backend/app/core/config.py`, `backend/Dockerfile`, and `backend/README.md`
- [ ] T005 [P] Implement the source→target matrix, archive materialization helpers, and source-signature cache primitives in `backend/app/services/content_exports.py` and `backend/app/services/content_files.py`
- [ ] T006 [P] Define shared response models and route skeletons for offer discovery, export preparation, and converted download in `backend/app/schemas/content_files.py` and `backend/app/api/routes/content_files.py`
- [ ] T007 Add structured logging and error-state mapping for converter availability, unsupported exports, and artifact failures in `backend/app/services/content_exports.py` and `backend/app/api/routes/content_files.py`

**Checkpoint**: Export persistence, config, route skeletons, and shared conversion semantics are ready for user-story delivery.

---

## Phase 3: User Story 1 - Выбрать совместимый формат и скачать книгу (Priority: P1) 🎯 MVP

**Goal**: Let the reader choose between the original file and at least one compatible converted format, then successfully download the selected artifact.

**Independent Test**: On a supported `fb2`, `epub`, or `txt` source, the detail page shows original and converted offers, the user selects a supported target, and receives a correctly named downloadable file with valid headers and content.

### Tests for User Story 1

- [ ] T008 [P] [US1] Add backend happy-path coverage for offer discovery and successful `EPUB`/`AZW3` export generation in `backend/tests/test_download_exports_api.py`
- [ ] T009 [P] [US1] Add frontend integration coverage for the format chooser and converted-download actions in `frontend/tests/integration/content-item-detail.spec.ts`

### Implementation for User Story 1

- [ ] T010 [US1] Implement original-plus-converted offer discovery for supported formats in `backend/app/services/content_exports.py`, `backend/app/api/routes/content_files.py`, and `backend/app/schemas/content_files.py`
- [ ] T011 [US1] Implement synchronous export preparation and converted artifact download handlers in `backend/app/services/content_exports.py`, `backend/app/api/routes/content_files.py`, and `backend/app/models/content_file_export.py`
- [ ] T012 [P] [US1] Extend catalog file API clients and content-item types for download offers in `frontend/lib/types/content-items.ts` and `frontend/lib/api/content-items.ts`
- [ ] T013 [US1] Render a compact original-vs-converted format chooser in `frontend/components/catalog/content-item-files.tsx`

**Checkpoint**: A supported book can be exported and downloaded in at least one converted format without breaking the original download link.

---

## Phase 4: User Story 2 - Понимать, что поддерживается и почему экспорт недоступен (Priority: P1)

**Goal**: Make availability transparent by returning clear supported, unsupported, pending, and error states while keeping the original download path intact.

**Independent Test**: For an unsupported source/target pair or missing converter runtime, the UI and API show a clear unavailable reason, converted download is not falsely advertised, and the original download still works when present.

### Tests for User Story 2

- [ ] T014 [P] [US2] Add backend coverage for unsupported matrix entries, missing converter runtime, and archive-ineligible sources in `backend/tests/test_download_exports_api.py` and `backend/tests/test_content_items_api.py`
- [ ] T015 [P] [US2] Add frontend integration coverage for disabled offers and friendly unsupported messaging in `frontend/tests/integration/content-item-detail.spec.ts`

### Implementation for User Story 2

- [ ] T016 [US2] Implement unsupported, pending, and error availability evaluation plus reason payloads in `backend/app/services/content_exports.py` and `backend/app/schemas/content_files.py`
- [ ] T017 [P] [US2] Preserve original-only behavior for direct download and OPDS acquisition when converted export is unavailable in `backend/app/services/content_files.py` and `backend/app/api/routes/opds.py`
- [ ] T018 [US2] Surface compact unsupported and retryable states in `frontend/components/catalog/content-item-files.tsx` and `frontend/lib/types/content-items.ts`

**Checkpoint**: Users understand what can be exported, what cannot, and why — without losing access to the original source file.

---

## Phase 5: User Story 3 - Повторно получать уже подготовленный export без лишнего ожидания (Priority: P2)

**Goal**: Reuse valid converted artifacts and invalidate stale ones when the source changes, so repeat downloads stay fast and trustworthy.

**Independent Test**: Re-request the same export for an unchanged source and confirm that a ready artifact is reused; then change the source signature and confirm that the stale artifact is not served as current.

### Tests for User Story 3

- [ ] T019 [P] [US3] Add backend coverage for cache hits, stale artifact invalidation, and regenerate-on-signature-change behavior in `backend/tests/test_download_exports_api.py`
- [ ] T020 [P] [US3] Add frontend coverage for repeated export requests reusing ready artifacts in `frontend/tests/integration/content-item-detail.spec.ts`

### Implementation for User Story 3

- [ ] T021 [US3] Implement artifact reuse, last-access updates, and stale transitions in `backend/app/services/content_exports.py` and `backend/app/models/content_file_export.py`
- [ ] T022 [US3] Expose cache-hit, pending, and retry semantics in prepare responses and offer payloads in `backend/app/api/routes/content_files.py`, `backend/app/schemas/content_files.py`, and `frontend/lib/api/content-items.ts`
- [ ] T023 [US3] Refresh the detail-page export actions to reuse ready artifacts without re-running full conversion in `frontend/components/catalog/content-item-files.tsx`

**Checkpoint**: Repeat downloads reuse valid artifacts, and stale exports are safely invalidated after source changes.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Finish documentation, runtime guidance, and end-to-end validation for the export workflow.

- [ ] T024 [P] Update export quickstart and public API documentation in `specs/014-reader-export-conversion/quickstart.md`, `docs/api.md`, and `frontend/README.md`
- [ ] T025 [P] Document `calibre` runtime prerequisites and export-cache operations in `infra/README.md` and `backend/README.md`
- [ ] T026 Run export-conversion validation and record final backend/frontend/manual smoke commands in `specs/014-reader-export-conversion/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks every user story.
- **Phase 3–5: User Stories** — all depend on Phase 2.
- **Phase 6: Polish** — depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)** — starts immediately after Foundational and is the recommended MVP slice.
- **US2 (P1)** — starts after Foundational; safest after US1 because it builds on the same offer-discovery surfaces, but it remains independently testable.
- **US3 (P2)** — starts after Foundational; recommended after US1 because cache reuse only matters once successful export generation exists.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1** to make converted downloads real
4. Deliver **US2** to make availability and failure states understandable
5. Deliver **US3** to make repeat downloads fast and cache-safe
6. Finish Polish

---

## Parallel Opportunities

### Phase 1

- `T002` can run in parallel with `T001` once the initial response shape is agreed.

### Phase 2

- `T004`, `T005`, and `T006` can run in parallel after `T003` defines the persistence model and migration target.

### User Story 1

- `T008` and `T009` can run in parallel.
- `T012` can run in parallel with backend implementation once the offer/prepare payload shape is stable.

### User Story 2

- `T014` and `T015` can run in parallel.
- `T017` and `T018` can run in parallel after `T016` freezes unsupported/pending/error states.

### User Story 3

- `T019` and `T020` can run in parallel.

---

## Parallel Example: User Story 1

```text
Task: T008 Add backend happy-path coverage for offer discovery and successful EPUB/AZW3 export generation in backend/tests/test_download_exports_api.py
Task: T009 Add frontend integration coverage for the format chooser and converted-download actions in frontend/tests/integration/content-item-detail.spec.ts
Task: T012 Extend catalog file API clients and content-item types for download offers in frontend/lib/types/content-items.ts and frontend/lib/api/content-items.ts
```

## Parallel Example: User Story 2

```text
Task: T014 Add backend coverage for unsupported matrix entries, missing converter runtime, and archive-ineligible sources in backend/tests/test_download_exports_api.py and backend/tests/test_content_items_api.py
Task: T015 Add frontend integration coverage for disabled offers and friendly unsupported messaging in frontend/tests/integration/content-item-detail.spec.ts
Task: T017 Preserve original-only behavior for direct download and OPDS acquisition when converted export is unavailable in backend/app/services/content_files.py and backend/app/api/routes/opds.py
```

## Parallel Example: User Story 3

```text
Task: T019 Add backend coverage for cache hits, stale artifact invalidation, and regenerate-on-signature-change behavior in backend/tests/test_download_exports_api.py
Task: T020 Add frontend coverage for repeated export requests reusing ready artifacts in frontend/tests/integration/content-item-detail.spec.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. Validate original download + converted export independently
5. Demo or ship the converted-download MVP before deeper availability/caching work

### Incremental Delivery

1. Build the shared export persistence/config/route foundation once
2. Ship **US1** to make converted downloads possible
3. Ship **US2** to make unsupported and failed states understandable
4. Ship **US3** to make cache reuse and stale invalidation trustworthy
5. Finish documentation and smoke validation in Phase 6

### Parallel Team Strategy

1. Pair on Setup + Foundational until the export model, matrix, and route contracts are stable
2. Then split by slice:
   - Developer A: US1 generation + download flow
   - Developer B: US2 availability states and UX messaging
   - Developer C: US3 cache reuse and stale invalidation
3. Rejoin for final docs and runtime validation

---

## Notes

- `[P]` tasks are limited to separate files or clear payload-freeze boundaries.
- This slice intentionally keeps OPDS acquisition on the original file path unless a later feature explicitly adds converted-feed acquisition logic.
- `calibre` availability is a runtime dependency of the feature and must be treated as part of the operator-visible setup, not as an implicit machine assumption.
- The recommended MVP scope is **US1 only** after Setup + Foundational, with **US2** as the immediate next delivery step.
