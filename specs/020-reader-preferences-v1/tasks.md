# Tasks: Reader Preferences v1

**Input**: Design documents from `/specs/020-reader-preferences-v1/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/reader-preferences-contract.md`

**Tests**: Tests are required for this feature because the specification, implementation plan, and quickstart explicitly call for regression coverage across immediate persistence, restore precedence, normal/zen coherence, and continuity-safe reader flows.

**Organization**: Tasks are grouped by user story so each slice can be implemented, validated, and demonstrated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes the exact file path(s) to change or validate

## Phase 1: Setup (Shared Contract & Test Surfaces)

**Purpose**: Prepare the shared fixtures, DTO surfaces, and reader entry wiring that the whole slice depends on.

- [x] T001 [P] Seed reader-preferences regression fixtures and helpers in `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/tests/integration/personalization-flow.spec.ts`
- [x] T002 [P] Define canonical `reader_preferences_v1` frontend DTOs and seed typings in `frontend/lib/types/personalization.ts` and `frontend/lib/server/personalization.ts`
- [x] T003 [P] Align personalization client/server plumbing for reader-preferences payloads in `frontend/lib/api/personalization.ts`, `frontend/lib/server/personalization.ts`, and `frontend/app/items/[id]/read/page.tsx`

**Checkpoint**: Shared test scaffolding and typed contract surfaces are ready for foundational reader-preference work.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Establish the shared normalization, restore, persistence, and presentation-token substrate required by every user story.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [x] T004 Implement `reader_preferences_v1` normalization, legacy-field fallback, and merge-safe serialization helpers in `frontend/components/reader/reader-state.ts`
- [x] T005 Implement effective preference resolution with current-book-payload precedence over latest user-scoped defaults in `frontend/components/reader/reader-view-state.ts` and `frontend/app/items/[id]/read/page.tsx`
- [x] T006 Implement an explicit preference-save path that persists on every control change without waiting for location updates in `frontend/components/reader/reader-view-state.ts` and `frontend/lib/api/personalization.ts`
- [x] T007 Implement shared reader presentation tokens and mode-agnostic CSS variable wiring for theme, typography, and width in `frontend/components/reader/reader-view.tsx` and `frontend/app/globals.css`

**Checkpoint**: The reader can resolve, save, and apply a normalized preference profile independent of location-only persistence.

---

## Phase 3: User Story 1 - Быстро настроить комфорт чтения (Priority: P1) 🎯 MVP

**Goal**: Let the reader change theme, font family, shared text size, line height, and content width from a compact in-reader surface with immediate visual feedback and no reading-context reset.

**Independent Test**: Open a book, change several comfort controls in under 15 seconds, and confirm the reading surface updates immediately while canonical position, active search context, and saved places remain intact.

### Tests for User Story 1

> **NOTE**: Write these tests first and confirm they fail before implementation.

- [x] T008 [P] [US1] Add integration coverage for immediate preference application and continuity-safe reflow in `frontend/tests/integration/content-item-reader.spec.ts`
- [x] T009 [P] [US1] Add unit coverage for preference normalization, curated option parsing, and shared text-scale mapping in `frontend/tests/unit/reader-page-navigation.spec.ts`

### Implementation for User Story 1

- [x] T010 [US1] Build the compact reader-preferences control surface with curated readable combinations and no save/reset/warning UX in `frontend/components/reader/reader-panels.tsx`
- [x] T011 [US1] Bind theme, font family, shared text scale, line height, and content width controls to live reader state in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-view.tsx`
- [x] T012 [US1] Apply curated `light`, `sepia`, and `dark` themes plus typography/width tokens to the reading surface in `frontend/app/globals.css` and `frontend/components/reader/reader-view.tsx`
- [x] T013 [US1] Preserve canonical locator, active search query/current match, and saved places while allowing stale selection popovers to close after reflow in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-panels.tsx`

**Checkpoint**: User Story 1 is independently functional as a calm, immediate, continuity-safe comfort-controls slice.

---

## Phase 4: User Story 2 - Вернуться к своим настройкам в следующую сессию (Priority: P1)

**Goal**: Persist reader preferences immediately, restore the current book’s saved payload on reopen, and seed other books from the latest user-scoped defaults when they do not yet have their own payload.

**Independent Test**: Change non-default preferences, reopen the same book to confirm its saved payload wins, then open another book without saved preferences and confirm it inherits the latest user-scoped defaults.

### Tests for User Story 2

> **NOTE**: Write these tests first and confirm they fail before implementation.

- [x] T014 [P] [US2] Add frontend persistence regressions for reopen precedence, cross-book seeding, and partial-payload fallback in `frontend/tests/integration/personalization-flow.spec.ts`
- [x] T015 [P] [US2] Add backend API coverage for nested preference merge, current-book precedence, and latest-user-default seeding in `backend/tests/test_personalization_api.py`

### Implementation for User Story 2

- [x] T016 [US2] Persist `reader_preferences_v1` immediately on every control change while preserving unrelated `view_preferences` fields in `frontend/components/reader/reader-view-state.ts` and `frontend/lib/api/personalization.ts`
- [x] T017 [US2] Seed first-open reader preferences from latest user-scoped defaults and prefer current-book payload on reopen in `frontend/app/items/[id]/read/page.tsx` and `frontend/lib/server/personalization.ts`
- [x] T018 [P] [US2] Serialize and hydrate reader-preference payloads through shared personalization DTOs in `frontend/lib/types/personalization.ts`, `frontend/lib/api/personalization.ts`, and `frontend/lib/server/personalization.ts`
- [x] T019 [US2] Harden backend personalization merge/restore semantics for `reader_preferences_v1` without adding a new settings surface in `backend/app/services/personalization.py`, `backend/app/schemas/personalization.py`, and `backend/app/api/routes/me.py`

**Checkpoint**: User Story 2 is independently functional for immediate persistence, same-book restore precedence, and cross-book default seeding.

---

## Phase 5: User Story 3 - Сохранять цельный визуальный опыт между normal и zen mode (Priority: P2)

**Goal**: Keep normal and zen mode visually coherent by consuming one shared preference model, preserving adjacent reader flows, and avoiding split-brain typography or mode-specific defaults.

**Independent Test**: Configure a non-default combination, switch between normal and zen, make one more preference change, and confirm both modes remain logically equivalent while search/saved-place/page-first flows stay intact.

### Tests for User Story 3

> **NOTE**: Write these tests first and confirm they fail before implementation.

- [x] T020 [P] [US3] Add integration regressions for normal↔zen preference coherence and survival of search/saved-places context in `frontend/tests/integration/personalization-flow.spec.ts`
- [x] T021 [P] [US3] Extend reader integration coverage for mode switching after non-default preference changes in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 3

- [x] T022 [US3] Replace remaining zen-only font-scale behavior with the shared `text_scale` preference model in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-view.tsx`
- [x] T023 [US3] Reuse one compact preference surface across normal and zen reader chrome in `frontend/components/reader/reader-panels.tsx` and `frontend/components/reader/reader-view.tsx`
- [x] T024 [US3] Map the shared preference tokens to mode-aware but logically equivalent presentation values in `frontend/app/globals.css` and `frontend/components/reader/reader-view.tsx`
- [x] T025 [US3] Keep mode switching continuity-safe for active search/current match, saved places, and page-first navigation semantics in `frontend/components/reader/reader-view-state.ts`

**Checkpoint**: User Story 3 is independently functional as a coherent normal/zen experience over one shared reader-preferences model.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Finish validation, documentation sync, and readability review across the full slice.

- [x] T026 [P] Refresh implementation-aligned notes in `specs/020-reader-preferences-v1/quickstart.md`, `specs/020-reader-preferences-v1/contracts/reader-preferences-contract.md`, and `specs/020-reader-preferences-v1/tasks.md`
- [x] T027 [P] Run frontend validation from `frontend/package.json` against `frontend/tests/integration/content-item-reader.spec.ts`, `frontend/tests/integration/personalization-flow.spec.ts`, `frontend/tests/unit/reader-page-navigation.spec.ts`, `frontend/tests/unit/reader-view-adapters.spec.ts`, `frontend/tests/unit/reader-scroll.spec.ts`, and `frontend/tests/unit/use-track-html-active-section.spec.ts`
- [x] T028 [P] Run backend personalization validation in `backend/tests/test_personalization_api.py`
- [x] T029 Run the reader-preferences smoke checklist from `specs/020-reader-preferences-v1/quickstart.md` through the targeted reader regressions in `frontend/tests/integration/content-item-reader.spec.ts`, `frontend/tests/integration/personalization-flow.spec.ts`, and the reader route wiring in `frontend/app/items/[id]/read/page.tsx`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks all user stories.
- **Phase 3: US1** — depends on Phase 2 and delivers the MVP reader-comfort controls.
- **Phase 4: US2** — depends on Phase 2 and should follow US1 once live controls exist for persistence/restore verification.
- **Phase 5: US3** — depends on Phase 2 and should follow US1/US2 so shared preference semantics are already live.
- **Phase 6: Polish** — depends on all desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: starts after Foundational; no dependency on later stories and is the recommended MVP.
- **US2 (P1)**: starts after Foundational, but is best delivered after US1 because it persists and restores the live preference model introduced there.
- **US3 (P2)**: starts after Foundational, but is safest after US1 and US2 because it hardens the shared model across both reader modes.

### Recommended Story Completion Order

1. **US1** — ship calm, immediate comfort controls.
2. **US2** — add persistence, reopen precedence, and cross-book seeding.
3. **US3** — finalize normal/zen coherence and continuity-safe mode switching.

### Within Each User Story

- Write tests first and confirm they fail before implementation.
- Normalize and serialize shared preference data before wiring UI behaviors that depend on it.
- Land state orchestration before CSS polish that assumes stable tokens.
- Validate each story independently before moving to the next checkpoint.

## Parallel Opportunities

- `T001`, `T002`, and `T003` can run in parallel because they touch separate setup surfaces.
- `T008` and `T009` can run in parallel for US1.
- `T014` and `T015` can run in parallel for US2.
- `T018` can run in parallel with `T019` once the persisted payload shape is fixed.
- `T020` and `T021` can run in parallel for US3.
- `T026`, `T027`, and `T028` can run in parallel before the final smoke flow in `T029`.

---

## Parallel Example: User Story 1

```text
Task: "Add integration coverage for immediate preference application and continuity-safe reflow in frontend/tests/integration/content-item-reader.spec.ts"
Task: "Add unit coverage for preference normalization, curated option parsing, and shared text-scale mapping in frontend/tests/unit/reader-page-navigation.spec.ts"
```

## Parallel Example: User Story 2

```text
Task: "Add frontend persistence regressions for reopen precedence, cross-book seeding, and partial-payload fallback in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Add backend API coverage for nested preference merge, current-book precedence, and latest-user-default seeding in backend/tests/test_personalization_api.py"
Task: "Serialize and hydrate reader-preference payloads through shared personalization DTOs in frontend/lib/types/personalization.ts, frontend/lib/api/personalization.ts, and frontend/lib/server/personalization.ts"
```

## Parallel Example: User Story 3

```text
Task: "Add integration regressions for normal↔zen preference coherence and survival of search/saved-places context in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Extend reader integration coverage for mode switching after non-default preference changes in frontend/tests/integration/content-item-reader.spec.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational.
3. Complete Phase 3: User Story 1.
4. **Stop and validate** immediate comfort-control changes plus continuity-safe behavior.
5. Demo the compact reader-preferences surface as the first usable slice.

### Incremental Delivery

1. Setup + Foundational establish the normalized preference substrate.
2. Add **US1** for compact in-reader comfort controls.
3. Add **US2** for immediate persistence and restore precedence.
4. Add **US3** for normal/zen coherence over the shared model.
5. Finish with validation and quickstart-driven smoke checks.

### Parallel Team Strategy

1. One developer can own normalization/persistence helpers in `frontend/components/reader/reader-state.ts` and `frontend/components/reader/reader-view-state.ts` while another prepares regression coverage in `frontend/tests/**`.
2. After Foundational is complete:
   - Developer A: US1 control surface + live application
   - Developer B: US2 persistence/restore precedence + backend hardening
   - Developer C: US3 normal/zen coherence + mode-switching regressions
3. Rejoin for polish, validation, and final readability review.

---

## Notes

- `[P]` tasks touch different files or separable concerns and can be parallelized safely.
- This slice stays bounded to the v1 comfort set only: `theme`, `font_family`, shared `text_scale`, `line_height`, and `content_width`.
- Current-book payload precedence over latest user-scoped defaults is intentional and must remain explicit in implementation and tests.
- Preference changes persist immediately on every control change; there is no `Save` / `Apply` button in v1.
- Search query/current match and saved places must survive preference changes; selection popovers may close when reflow invalidates their previous geometry.
- Allowed preference combinations are curated/readable by construction; do not add warning, reset-suggestion, or auto-correction UX in this slice.
- Validated on 2026-04-25 with targeted frontend regressions (64 passed), `npm run typecheck`, `npm run lint`, and `uv run pytest tests/test_personalization_api.py` (11 passed).
