# Tasks: Поиск по метаданным и полнотекстовый поиск в личной библиотеке

**Input**: Design documents from `/specs/012-personal-library-search/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/personal-library-search.openapi.yaml`, `quickstart.md`

**Tests**: This feature is explicitly contract-driven and test-backed, so every user story includes backend and/or frontend regression coverage for scope boundaries, no-fallback guarantees, and multi-user isolation.

**Organization**: Tasks are grouped by user story so each slice can be implemented, tested, and demonstrated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]` ... `[US5]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare shared test and contract-alignment surfaces for the metadata-only catalog and personal-search slice.

- [X] T001 Create feature-focused backend and frontend test shells in `backend/tests/test_personal_library_search_api.py` and `frontend/tests/integration/personal-library-search.spec.ts`
- [X] T002 [P] Add shared DTO placeholders matching `specs/012-personal-library-search/contracts/personal-library-search.openapi.yaml` in `backend/app/schemas/content_items.py`, `backend/app/schemas/personalization.py`, `frontend/lib/types/content-items.ts`, and `frontend/lib/types/personalization.ts`
- [X] T003 [P] Document feature-specific smoke expectations and out-of-scope boundaries in `specs/012-personal-library-search/quickstart.md`, `docs/api.md`, and `docs/ingestion.md`

**Checkpoint**: Shared contract/test surfaces are ready for foundational implementation.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build the shared persistence, projection, and contract foundations that every story depends on.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [X] T004 Create the migration for `content_items.searchable_metadata_text` and stale-capable personal artifact status/index updates in `backend/alembic/versions/20260405_00xx_add_catalog_metadata_projection_and_personal_search_state.py`
- [X] T005 [P] Add SQLAlchemy model support for metadata projection and expanded personal artifact states in `backend/app/models/content_item.py`, `backend/app/models/user_content_artifact.py`, and `backend/app/models/__init__.py`
- [X] T006 [P] Implement shared metadata-projection and bibliographic-label builders in `backend/app/services/ingestion.py` and `backend/app/services/content_items.py`
- [X] T007 [P] Align backend/frontend request-response shapes with `specs/012-personal-library-search/contracts/personal-library-search.openapi.yaml` in `backend/app/schemas/content_items.py`, `backend/app/schemas/personalization.py`, `frontend/lib/api/content-items.ts`, `frontend/lib/api/personalization.ts`, `frontend/lib/server/personalization.ts`, `frontend/lib/types/content-items.ts`, and `frontend/lib/types/personalization.ts`
- [X] T008 Wire shared route/auth scaffolding for personal-search surfaces in `backend/app/api/routes/me.py`, `backend/app/api/router.py`, and `frontend/lib/api/client.ts`

**Checkpoint**: Shared persistence and contract foundations are ready; user-story work can proceed in priority order or in parallel where dependencies allow.

---

## Phase 3: User Story 1 - Глобальный каталог ищет только по metadata (Priority: P1) 🎯 MVP

**Goal**: Let anonymous and authenticated users search the shared library only through metadata, with no hidden fallback to global body text or semantic preview.

**Independent Test**: A query by title, author, series, summary, or annotation returns catalog results, while a phrase that exists only in body text does not appear in catalog or OPDS results.

### Tests for User Story 1

- [X] T009 [P] [US1] Add backend regression coverage for metadata-only catalog search, body-text negative cases, and OPDS parity in `backend/tests/test_content_items_api.py` and `backend/tests/test_opds_api.py`
- [X] T010 [P] [US1] Add frontend regression coverage proving catalog UX no longer uses semantic/global-text fallbacks in `frontend/tests/integration/catalog-list.spec.ts`

### Implementation for User Story 1

- [X] T011 [US1] Replace catalog free-text query construction with metadata-only projection search in `backend/app/services/content_items.py`
- [X] T012 [US1] Route OPDS search through the same metadata-only builder in `backend/app/services/opds.py`
- [X] T013 [P] [US1] Expose explicit `search_scope=catalog-metadata` fields in `backend/app/api/routes/content_items.py`, `backend/app/schemas/content_items.py`, `frontend/lib/api/content-items.ts`, and `frontend/lib/types/content-items.ts`
- [X] T014 [US1] Remove catalog semantic preview calls and replace them with metadata-only scope messaging in `frontend/app/catalog/page.tsx`, `frontend/components/catalog/semantic-search-results.tsx`, and `frontend/components/catalog/catalog-search-form.tsx`

**Checkpoint**: Global catalog and OPDS search are metadata-only and no longer hide whole-library text or semantic fallbacks.

---

## Phase 4: User Story 2 - Богатые FB2 metadata поддерживают metadata-only discovery (Priority: P1)

**Goal**: Enrich FB2 extraction and normalization so the catalog remains useful without global full-text search.

**Independent Test**: A user can find an FB2 book by original title, translator, genre, keyword, or identifier, and the catalog/detail surfaces preserve the raw bibliographic tail without exposing book body text.

### Tests for User Story 2

- [X] T015 [P] [US2] Expand the FB2 metadata matrix coverage for plain-file and zip-backed ingestion in `backend/tests/test_ingestion_metadata.py`
- [X] T016 [P] [US2] Add frontend coverage for richer bibliographic fields in catalog/detail rendering in `frontend/tests/integration/content-item-detail.spec.ts` and `frontend/tests/integration/catalog-list.spec.ts`

### Implementation for User Story 2

- [X] T017 [US2] Expand FB2 extraction for original title, translators, genres, keywords, source language, raw publication date, publisher, and identifiers in `backend/app/services/ingestion.py`
- [X] T018 [US2] Normalize searchable bibliographic labels and preserve explainable raw metadata tails in `backend/app/services/ingestion.py`
- [X] T019 [US2] Map richer bibliographic metadata into catalog card/detail DTOs and the metadata projection in `backend/app/services/content_items.py` and `backend/app/schemas/content_items.py`
- [X] T020 [P] [US2] Render richer catalog bibliography and detail blocks in `frontend/components/catalog/catalog-list.tsx`, `frontend/components/catalog/catalog-preview-pane.tsx`, and `frontend/components/catalog/content-item-detail.tsx`

**Checkpoint**: Rich FB2 metadata powers catalog discovery without reintroducing global full-text search.

---

## Phase 5: User Story 3 - Материал попадает в личную библиотеку и показывает freshness state (Priority: P2)

**Goal**: Let authenticated users materialize catalog items into their personal library via open/add flows and see explicit `absent` / `ready` / `stale` / `error` availability states.

**Independent Test**: A signed-in user opens or adds a catalog item, sees it become available in personal scope, and later gets an explicit stale/refresh explanation when the source signature changes.

### Tests for User Story 3

- [X] T021 [P] [US3] Add backend coverage for personal availability states, delete/rematerialize behavior, and stale detection in `backend/tests/test_personalization_api.py` and `backend/tests/test_reader_api.py`
- [X] T022 [P] [US3] Add frontend coverage for personal-context empty/ready/stale messaging in `frontend/tests/integration/personalization-flow.spec.ts`

### Implementation for User Story 3

- [X] T023 [US3] Replace 404-only personal-copy semantics with explicit availability projection in `backend/app/api/routes/me.py`, `backend/app/services/personalization.py`, and `backend/app/schemas/personalization.py`
- [X] T024 [US3] Add freshness checks and stale/error state transitions for personal artifacts in `backend/app/services/personal_content.py` and `backend/app/services/reader.py`
- [X] T025 [US3] Add an authenticated add-to-personal-library flow and deduplicated materialization path in `backend/app/api/routes/me.py`, `backend/app/services/personal_content.py`, and `backend/app/services/personalization.py`
- [X] T026 [P] [US3] Surface availability status and next-step CTAs in `frontend/app/items/[id]/page.tsx`, `frontend/components/catalog/content-item-text-status.tsx`, `frontend/components/app/personal-context.tsx`, and `frontend/components/app/personal-context-empty-state.tsx`

**Checkpoint**: Personal-library materialization is explicit, freshness-aware, and explainable without hidden fallbacks.

---

## Phase 6: User Story 4 - Полнотекстовый поиск работает только внутри личной библиотеки пользователя (Priority: P3)

**Goal**: Provide authenticated, user-scoped full-text search over personal artifacts only, with strict multi-user isolation and no fallback to shared corpus text.

**Independent Test**: User A can full-text search their personal copy, User B cannot see those hits before adding the same item independently, and absent/stale items never trigger global-text fallback.

### Tests for User Story 4

- [X] T027 [P] [US4] Add authenticated backend contract/integration coverage for `/me/search/full-text`, no-global-fallback guarantees, and multi-user isolation in `backend/tests/test_personal_library_search_api.py` and `backend/tests/test_auth_guards.py`
- [X] T028 [P] [US4] Add frontend client/page coverage for personal full-text results, empty states, and stale states in `frontend/tests/unit/personalization-api.spec.ts` and `frontend/tests/integration/personal-library-search.spec.ts`

### Implementation for User Story 4

- [X] T029 [US4] Implement personal search artifact building and query helpers in `backend/app/services/personal_search.py` and `backend/app/services/personal_content.py`
- [X] T030 [US4] Wire authenticated `/me/search/full-text` request/response handling in `backend/app/api/routes/me.py`, `backend/app/services/personalization.py`, and `backend/app/schemas/personalization.py`
- [X] T031 [P] [US4] Add browser/server helpers for personal full-text search in `frontend/lib/api/personalization.ts`, `frontend/lib/server/personalization.ts`, and `frontend/lib/types/personalization.ts`
- [X] T032 [US4] Build the dedicated personal full-text search screen in `frontend/app/me/search/page.tsx` and `frontend/components/personal/personal-library-search.tsx`

**Checkpoint**: Personal full-text search works only inside the current user’s library and remains isolated from the shared catalog and other users.

---

## Phase 7: User Story 5 - Пользователь ясно видит границу между каталогом и личным поиском (Priority: P4)

**Goal**: Make catalog metadata search and personal full-text search visibly distinct across navigation, copy, and CTAs.

**Independent Test**: A user can tell from the UI which mode they are in, why a catalog hit may be unavailable for personal full-text search, and where to go next to enable that search.

### Tests for User Story 5

- [X] T033 [P] [US5] Add frontend regression coverage for mode separation, CTA routing, and scope labels in `frontend/tests/integration/personal-library-search.spec.ts` and `frontend/tests/unit/app-nav.spec.tsx`

### Implementation for User Story 5

- [X] T034 [US5] Update home/catalog/personal navigation and copy to distinguish shared metadata search from personal full-text search in `frontend/app/page.tsx`, `frontend/app/catalog/page.tsx`, `frontend/app/me/page.tsx`, and `frontend/components/app/app-nav.tsx`
- [X] T035 [US5] Add catalog-to-personal-library handoff CTAs and scope explanations in `frontend/components/catalog/catalog-preview-pane.tsx`, `frontend/components/catalog/content-item-detail.tsx`, and `frontend/components/app/personal-context.tsx`
- [X] T036 [US5] Add explicit scope badges and empty-state messaging in `frontend/components/catalog/catalog-search-form.tsx`, `frontend/components/catalog/semantic-search-results.tsx`, and `frontend/components/personal/personal-library-search.tsx`

**Checkpoint**: The product clearly communicates the difference between global metadata discovery and personal full-text search.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Finish documentation, scope hardening, and final quickstart validation across all stories.

- [X] T037 [P] Update documentation for metadata-only catalog search, richer FB2 metadata, and personal full-text scope in `docs/api.md`, `docs/architecture.md`, `docs/ingestion.md`, `docs/frontend-ui-baseline.md`, and `docs/mvp.md`
- [X] T038 [P] Remove stale references to whole-library full-text, global OpenSearch, and catalog semantic fallback from `README.md`, `backend/README.md`, and `frontend/README.md`
- [X] T039 Run the full feature quickstart and capture any final validation-path deltas in `specs/012-personal-library-search/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks every user story.
- **Phase 3–7: User Stories** — all depend on Phase 2.
- **Phase 8: Polish** — depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)** — starts immediately after Foundational and is the minimum product slice for strict metadata-only catalog behavior.
- **US2 (P1)** — starts after Foundational and strengthens the same metadata-only catalog promise; recommended before broad rollout of US1.
- **US3 (P2)** — starts after Foundational; recommended after US1/US2 so personal-library states are grounded in the new catalog DTOs.
- **US4 (P3)** — depends on US3’s personal artifact lifecycle and availability states.
- **US5 (P4)** — can start after Foundational, but is safest once US1–US4 have frozen their product copy and route surfaces.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1** to remove hidden global-text fallbacks from the catalog
4. Deliver **US2** to restore discovery quality through richer FB2 metadata
5. Deliver **US3** to make personal-library materialization and freshness explicit
6. Deliver **US4** to add strictly user-scoped personal full-text search
7. Deliver **US5** to clarify the boundary between both search modes end to end
8. Finish Polish

---

## Parallel Opportunities

### Phase 1

- `T002` and `T003` can run in parallel after `T001` defines the feature test surface.

### Phase 2

- `T005`, `T006`, and `T007` can run in parallel once the migration shape in `T004` is agreed.

### User Story 1

- `T009` and `T010` can run in parallel.
- `T013` can run in parallel with backend query work in `T011` once the DTO field names are frozen.

### User Story 2

- `T015` and `T016` can run in parallel.
- `T020` can run in parallel with backend DTO mapping in `T019` once the payload shape is stable.

### User Story 3

- `T021` and `T022` can run in parallel.
- `T026` can run in parallel with backend state transitions in `T023` and `T024` once availability enums are frozen.

### User Story 4

- `T027` and `T028` can run in parallel.
- `T031` can run in parallel with backend route work in `T030` once the request/response schema is fixed.

### User Story 5

- `T034` and `T036` can run in parallel after the personal-search screen in `T032` exists.

---

## Parallel Example: User Story 1

```text
Task: T009 Add backend regression coverage for metadata-only catalog search, body-text negative cases, and OPDS parity in backend/tests/test_content_items_api.py and backend/tests/test_opds_api.py
Task: T010 Add frontend regression coverage proving catalog UX no longer uses semantic/global-text fallbacks in frontend/tests/integration/catalog-list.spec.ts
Task: T013 Expose explicit search_scope=catalog-metadata fields in backend/app/api/routes/content_items.py, backend/app/schemas/content_items.py, frontend/lib/api/content-items.ts, and frontend/lib/types/content-items.ts
```

## Parallel Example: User Story 2

```text
Task: T015 Expand the FB2 metadata matrix coverage for plain-file and zip-backed ingestion in backend/tests/test_ingestion_metadata.py
Task: T016 Add frontend coverage for richer bibliographic fields in catalog/detail rendering in frontend/tests/integration/content-item-detail.spec.ts and frontend/tests/integration/catalog-list.spec.ts
Task: T020 Render richer catalog bibliography and detail blocks in frontend/components/catalog/catalog-list.tsx, frontend/components/catalog/catalog-preview-pane.tsx, and frontend/components/catalog/content-item-detail.tsx
```

## Parallel Example: User Story 3

```text
Task: T021 Add backend coverage for personal availability states, delete/rematerialize behavior, and stale detection in backend/tests/test_personalization_api.py and backend/tests/test_reader_api.py
Task: T022 Add frontend coverage for personal-context empty/ready/stale messaging in frontend/tests/integration/personalization-flow.spec.ts
Task: T026 Surface availability status and next-step CTAs in frontend/app/items/[id]/page.tsx, frontend/components/catalog/content-item-text-status.tsx, frontend/components/app/personal-context.tsx, and frontend/components/app/personal-context-empty-state.tsx
```

## Parallel Example: User Story 4

```text
Task: T027 Add authenticated backend contract/integration coverage for /me/search/full-text, no-global-fallback guarantees, and multi-user isolation in backend/tests/test_personal_library_search_api.py and backend/tests/test_auth_guards.py
Task: T028 Add frontend client/page coverage for personal full-text results, empty states, and stale states in frontend/tests/unit/personalization-api.spec.ts and frontend/tests/integration/personal-library-search.spec.ts
Task: T031 Add browser/server helpers for personal full-text search in frontend/lib/api/personalization.ts, frontend/lib/server/personalization.ts, and frontend/lib/types/personalization.ts
```

## Parallel Example: User Story 5

```text
Task: T033 Add frontend regression coverage for mode separation, CTA routing, and scope labels in frontend/tests/integration/personal-library-search.spec.ts and frontend/tests/unit/app-nav.spec.tsx
Task: T034 Update home/catalog/personal navigation and copy to distinguish shared metadata search from personal full-text search in frontend/app/page.tsx, frontend/app/catalog/page.tsx, frontend/app/me/page.tsx, and frontend/components/app/app-nav.tsx
Task: T036 Add explicit scope badges and empty-state messaging in frontend/components/catalog/catalog-search-form.tsx, frontend/components/catalog/semantic-search-results.tsx, and frontend/components/personal/personal-library-search.tsx
```

---

## Implementation Strategy

### MVP First (US1 + US2)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Deliver **US1** to make catalog behavior strictly metadata-only
4. Deliver **US2** to keep catalog discovery useful with richer FB2 metadata
5. Validate the metadata-only catalog against the body-text negative scenarios before expanding into personal search

### Incremental Delivery

1. Build the shared projection/contract foundation once
2. Ship **US1** to remove hidden global-text fallbacks
3. Ship **US2** to strengthen metadata coverage and discovery quality
4. Ship **US3** to make personal artifact states explicit
5. Ship **US4** to unlock personal full-text search without shared-corpus leakage
6. Ship **US5** to clarify the search-mode boundary in the UI
7. Finish documentation and quickstart validation in Phase 8

### Parallel Team Strategy

1. Pair on Setup + Foundational until the migration and DTO surfaces are stable
2. Then split by slice:
	- Developer A: US1 catalog metadata-only search and OPDS parity
	- Developer B: US2 FB2 metadata extraction and catalog rendering
	- Developer C: US3 personal artifact lifecycle and freshness states
	- Developer D: US4 personal full-text search API and screen
	- Developer E: US5 copy, navigation, and boundary messaging
3. Rejoin for Polish, docs, and quickstart validation

---

## Notes

- `[P]` tasks are limited to separate files or frozen payload boundaries.
- The slice explicitly excludes whole-library full-text indexing, global OpenSearch-scale search, and global semantic search in catalog UX.
- Backend and frontend tests explicitly cover **no hidden global text fallback** and **multi-user isolation**.
- `content_texts` / `text_chunks` remain out of scope as a shared catalog search corpus; the only shared free-text surface in this feature is `content_items.searchable_metadata_text`, which is metadata-only.
- Recommended MVP scope is **US1 + US2**, because strict metadata-only behavior without richer FB2 coverage would satisfy the boundary but underdeliver on discoverability.
