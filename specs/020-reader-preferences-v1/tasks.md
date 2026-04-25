# Tasks: Reader Preferences v1 — Reader Refactor First

**Input**: Design documents from `/specs/020-reader-preferences-v1/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/reader-preferences-contract.md`

**Tests**: Required. This feature is explicitly regression-prone: normal and zen mode currently share behavior unevenly, preference chrome can become noisy in zen mode, and reader changes easily regress continuity/search/saved places. Every user-story phase therefore starts with characterization or regression tests.

**Organization**: Tasks are grouped by user story and front-loaded with architectural safety work so preferences v1 can land as a controlled refactor instead of more mode-specific branching.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel because it touches different files or independent validation surfaces
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`) for user-story phases only
- Every task includes exact repository-relative file paths

---

## Phase 1: Setup (Characterization & Refactor Baseline)

**Purpose**: Freeze the currently expected reader behavior before moving code around, especially around normal/zen parity, preference chrome, current position, search, saved places, and selection popovers.

- [ ] T001 [P] Add normal-mode characterization coverage for current reader footer/status, preferences toggle, search toggle, saved places, and no duplicated progress chrome in `frontend/tests/integration/content-item-reader.spec.ts`
- [ ] T002 [P] Add zen-mode characterization coverage for entering/exiting zen, keyboard/page zones, saved-places panel, search panel, and absence of a blocking preferences popup in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T003 [P] Add unit coverage for existing reader preference normalization, legacy flat-key fallback, and merge-safe serialization in `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T004 [P] Document the current refactor target and non-goals in `specs/020-reader-preferences-v1/quickstart.md`

**Checkpoint**: Existing reader behavior is protected by failing-or-passing characterization tests before structural changes begin.

---

## Phase 2: Foundational (Reader Architecture Refactor — Blocking)

**Purpose**: Separate reader domain state, preference state, mode chrome, and presentation tokens so normal and zen consume one shared model instead of accumulating divergent behavior.

**⚠️ CRITICAL**: No user story implementation should continue until this phase is complete and targeted reader tests are green.

- [ ] T005 Extract reader preference constants, coercion, normalization, equality, and `reader_preferences_v1` serialization from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-preferences.ts`
- [ ] T006 Update imports and re-exports for extracted preference helpers in `frontend/components/reader/reader-state.ts`, `frontend/components/reader/reader-view-state.ts`, and `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T007 Extract reader search session helpers from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-search.ts`
- [ ] T008 Extract reader position, locator, page navigation, resume target, and saved-place helpers from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-navigation.ts`
- [ ] T009 Extract `useHydrateReaderState`, `usePersistReaderProgress`, `useResumeAnchorScroll`, and `useTrackHtmlActiveSection` from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-persistence.ts`
- [ ] T010 Refactor `frontend/components/reader/reader-state.ts` into a compatibility barrel that exports helpers from `frontend/components/reader/reader-preferences.ts`, `frontend/components/reader/reader-search.ts`, `frontend/components/reader/reader-navigation.ts`, and `frontend/components/reader/reader-persistence.ts`
- [ ] T011 Extract mode switching, zen front-matter visibility, zen saved-places visibility, and body overflow handling from `frontend/components/reader/reader-view-state.ts` into new `frontend/components/reader/reader-mode-state.ts`
- [ ] T012 Extract selection capture, popover dismissal, copy feedback, and selection side-effects from `frontend/components/reader/reader-view-state.ts` into new `frontend/components/reader/reader-selection-state.ts`
- [ ] T013 Extract preference mutation and immediate-save orchestration from `frontend/components/reader/reader-view-state.ts` into new `frontend/components/reader/reader-preference-state.ts`
- [ ] T014 Refactor `frontend/components/reader/reader-view-state.ts` to compose `reader-mode-state.ts`, `reader-selection-state.ts`, `reader-preference-state.ts`, `reader-search.ts`, and `reader-navigation.ts` without changing the public return shape consumed by `frontend/components/reader/reader-view.tsx`
- [ ] T015 Split monolithic panel components from `frontend/components/reader/reader-panels.tsx` into new `frontend/components/reader/reader-toolbar.tsx`, `frontend/components/reader/reader-preferences-panel.tsx`, `frontend/components/reader/reader-reading-surface.tsx`, and `frontend/components/reader/reader-sidebar-panels.tsx`
- [ ] T016 Refactor `frontend/components/reader/reader-panels.tsx` into a compatibility barrel that re-exports panel components from the split files so existing imports keep working during the transition
- [ ] T017 Replace remaining `zenFontScale` naming in `frontend/components/reader/reader-view.tsx`, `frontend/components/reader/reader-view-state.ts`, and `frontend/components/reader/reader-reading-surface.tsx` with shared `textScale` naming while preserving the persisted `text_scale` contract
- [ ] T018 Run targeted frontend regression tests for `frontend/tests/integration/content-item-reader.spec.ts`, `frontend/tests/integration/personalization-flow.spec.ts`, and `frontend/tests/unit/reader-page-navigation.spec.ts` from `frontend/package.json`

**Checkpoint**: Reader internals are modular, normal/zen mode no longer depend on divergent text-scale state, and characterization tests still pass.

---

## Phase 3: User Story 1 - Быстро настроить комфорт чтения (Priority: P1) 🎯 MVP

**Goal**: Let a reader change theme, font family, shared text size, line height, and content width quickly from a calm in-reader surface without losing current position, search state, or saved places.

**Independent Test**: Open any readable item, change all five controls in normal mode in under 15 seconds, and verify text presentation updates immediately while the visible reading context, search query/current match, and saved places survive.

### Tests for User Story 1

> **NOTE**: Write these tests first and confirm they fail before implementation when behavior is missing.

- [ ] T019 [P] [US1] Add normal-mode integration coverage for immediate theme, font family, text scale, line-height, and content-width application in `frontend/tests/integration/content-item-reader.spec.ts`
- [ ] T020 [P] [US1] Add regression coverage that preference changes preserve current place, active search query/current match, and saved places in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T021 [P] [US1] Add unit coverage for curated option parsing, invalid-value fallback, and shared text-scale token mapping in `frontend/tests/unit/reader-page-navigation.spec.ts`

### Implementation for User Story 1

- [ ] T022 [US1] Implement the compact normal-mode preferences trigger and inline panel behavior in `frontend/components/reader/reader-toolbar.tsx` and `frontend/components/reader/reader-preferences-panel.tsx`
- [ ] T023 [US1] Bind all five preference controls to the shared preference state from `frontend/components/reader/reader-preference-state.ts` through `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-view.tsx`
- [ ] T024 [US1] Apply curated `light`, `sepia`, and `dark` theme tokens plus typography and width tokens in `frontend/app/globals.css` and `frontend/components/reader/reader-reading-surface.tsx`
- [ ] T025 [US1] Ensure preference-triggered reflow closes stale selection popovers but does not clear active search or saved places in `frontend/components/reader/reader-selection-state.ts` and `frontend/components/reader/reader-preference-state.ts`
- [ ] T026 [US1] Validate normal-mode comfort controls against `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/tests/integration/personalization-flow.spec.ts`

**Checkpoint**: User Story 1 is independently functional as the MVP comfort-controls slice.

---

## Phase 4: User Story 2 - Вернуться к своим настройкам в следующую сессию (Priority: P1)

**Goal**: Persist preferences immediately, restore the current book payload on reopen, and seed first-open books from the latest user-scoped defaults without introducing a new settings subsystem.

**Independent Test**: Change non-default preferences, reload/reopen the same book and confirm its payload wins, then open a different book without saved preferences and confirm it inherits latest user defaults.

### Tests for User Story 2

> **NOTE**: Write these tests first and confirm they fail before implementation when behavior is missing.

- [ ] T027 [P] [US2] Add frontend persistence regressions for same-book reload restore, current-book precedence, cross-book seeding, and partial-payload fallback in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T028 [P] [US2] Add backend API regressions for nested `reader_preferences_v1` merge, unrelated `view_preferences` preservation, and latest-reader-state seed behavior in `backend/tests/test_personalization_api.py`

### Implementation for User Story 2

- [ ] T029 [US2] Persist the full normalized `reader_preferences_v1` object on every control change while preserving `saved_places`, `catalog_return_href`, `reader_type`, and `source_format` in `frontend/components/reader/reader-preference-state.ts` and `frontend/lib/api/personalization.ts`
- [ ] T030 [US2] Resolve preference precedence as current book payload before latest user-scoped seed before defaults in `frontend/components/reader/reader-preferences.ts` and `frontend/components/reader/reader-preference-state.ts`
- [ ] T031 [US2] Seed first-open reader preferences from existing personalization server data in `frontend/app/items/[id]/read/page.tsx` and `frontend/lib/server/personalization.ts`
- [ ] T032 [P] [US2] Type the preference seed and persisted payload flow in `frontend/lib/types/personalization.ts`, `frontend/lib/api/personalization.ts`, and `frontend/lib/server/personalization.ts`
- [ ] T033 [US2] Harden backend personalization merge/restore semantics without adding a new settings endpoint in `backend/app/services/personalization.py`, `backend/app/schemas/personalization.py`, and `backend/app/api/routes/me.py`
- [ ] T034 [US2] Validate persistence and restore behavior with `frontend/tests/integration/personalization-flow.spec.ts` and `backend/tests/test_personalization_api.py`

**Checkpoint**: User Story 2 is independently functional for immediate persistence and restore/seed precedence.

---

## Phase 5: User Story 3 - Сохранять цельный визуальный опыт между normal и zen mode (Priority: P2)

**Goal**: Make normal and zen mode feel like the same reading environment with different chrome density, not two independent configurations or a zen-specific popup-heavy branch.

**Independent Test**: Configure non-default preferences, enter zen mode, change a preference, exit zen mode, and verify both modes preserve equivalent presentation state while page navigation/search/saved places remain usable.

### Tests for User Story 3

> **NOTE**: Write these tests first and confirm they fail before implementation when behavior is missing.

- [ ] T035 [P] [US3] Add integration regressions for normal↔zen preference coherence and no split-brain text scale in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T036 [P] [US3] Add zen UX regressions for non-blocking preferences access, exit behavior, page zones, search preservation, and saved-places preservation in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 3

- [ ] T037 [US3] Redesign zen preferences access as compact toolbar-triggered or collapsible chrome instead of an always-visible popup/panel in `frontend/components/reader/reader-toolbar.tsx`, `frontend/components/reader/reader-preferences-panel.tsx`, and `frontend/components/reader/reader-view.tsx`
- [ ] T038 [US3] Route zen and normal preference controls through the same handlers and same `ReaderPreferencesV1` state in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-preference-state.ts`
- [ ] T039 [US3] Remove mode-specific text-size data attributes in favor of shared `data-reader-text-scale` mapping in `frontend/components/reader/reader-reading-surface.tsx` and `frontend/app/globals.css`
- [ ] T040 [US3] Keep mode switching continuity-safe for active search/current match, saved places, current locator, and page-first navigation in `frontend/components/reader/reader-mode-state.ts`, `frontend/components/reader/reader-search.ts`, and `frontend/components/reader/reader-navigation.ts`
- [ ] T041 [US3] Validate zen/normal parity with `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/tests/integration/personalization-flow.spec.ts`

**Checkpoint**: User Story 3 is independently functional as a coherent normal/zen experience over one shared preference model.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Finish documentation, broad validation, readability review, and cleanup after the refactor.

- [ ] T042 [P] Update implementation-aligned notes, smoke steps, and refactor module map in `specs/020-reader-preferences-v1/quickstart.md`, `specs/020-reader-preferences-v1/contracts/reader-preferences-contract.md`, and `docs/frontend-ui-baseline.md`
- [ ] T043 [P] Run full frontend validation from `frontend/package.json`: `npm run typecheck`, `npm run lint`, and `npm run test`
- [ ] T044 [P] Run backend personalization validation from `backend/pyproject.toml` against `backend/tests/test_personalization_api.py` if backend files changed
- [ ] T045 Perform manual reader smoke validation from `specs/020-reader-preferences-v1/quickstart.md` against `frontend/app/items/[id]/read/page.tsx`, `frontend/components/reader/reader-view.tsx`, and `frontend/components/reader/reader-reading-surface.tsx`
- [ ] T046 Remove temporary compatibility exports only if all imports have migrated cleanly in `frontend/components/reader/reader-state.ts` and `frontend/components/reader/reader-panels.tsx`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks all user stories.
- **Phase 3: US1** — depends on Phase 2 and delivers the MVP comfort-control experience.
- **Phase 4: US2** — depends on Phase 2; best executed after US1 because persistence validates live controls.
- **Phase 5: US3** — depends on Phase 2; best executed after US1/US2 so normal/zen parity hardens an already shared model.
- **Phase 6: Polish** — depends on all desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: Starts after Foundational; no dependency on US2/US3 and is the recommended MVP.
- **US2 (P1)**: Starts after Foundational, but should follow US1 for practical validation of immediate-save controls.
- **US3 (P2)**: Starts after Foundational, but should follow US1 and US2 to avoid rebuilding zen UX over unstable preference persistence.

### Recommended Story Completion Order

1. **US1** — compact, immediate normal-mode comfort controls.
2. **US2** — immediate persistence, same-book restore, cross-book seed.
3. **US3** — zen/normal coherence and non-blocking zen preferences UX.

### Within Each User Story

- Write tests first and confirm they fail before implementation when new behavior is absent.
- Keep behavior-preserving refactors separate from feature behavior changes.
- Preserve the public reader route and `ReaderView` API unless a task explicitly says otherwise.
- Validate each checkpoint before moving to the next phase.

---

## Parallel Opportunities

- `T001`, `T002`, `T003`, and `T004` can run in parallel because they touch separate test/docs surfaces.
- In Phase 2, helper extraction tasks `T005`, `T007`, `T008`, and `T009` can be prepared in parallel, but `T010` and `T014` must integrate them sequentially.
- `T011`, `T012`, and `T013` can be developed in parallel after the helper boundaries are agreed.
- `T019`, `T020`, and `T021` can run in parallel for US1.
- `T027` and `T028` can run in parallel for US2.
- `T032` can run in parallel with backend hardening `T033` once the payload shape is fixed.
- `T035` and `T036` can run in parallel for US3.
- `T042`, `T043`, and `T044` can run in parallel before the manual smoke task `T045`.

---

## Parallel Example: User Story 1

```text
Task: "Add normal-mode integration coverage for immediate theme, font family, text scale, line-height, and content-width application in frontend/tests/integration/content-item-reader.spec.ts"
Task: "Add regression coverage that preference changes preserve current place, active search query/current match, and saved places in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Add unit coverage for curated option parsing, invalid-value fallback, and shared text-scale token mapping in frontend/tests/unit/reader-page-navigation.spec.ts"
```

## Parallel Example: User Story 2

```text
Task: "Add frontend persistence regressions for same-book reload restore, current-book precedence, cross-book seeding, and partial-payload fallback in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Add backend API regressions for nested reader_preferences_v1 merge, unrelated view_preferences preservation, and latest-reader-state seed behavior in backend/tests/test_personalization_api.py"
Task: "Type the preference seed and persisted payload flow in frontend/lib/types/personalization.ts, frontend/lib/api/personalization.ts, and frontend/lib/server/personalization.ts"
```

## Parallel Example: User Story 3

```text
Task: "Add integration regressions for normal↔zen preference coherence and no split-brain text scale in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Add zen UX regressions for non-blocking preferences access, exit behavior, page zones, search preservation, and saved-places preservation in frontend/tests/integration/content-item-reader.spec.ts"
```

---

## Implementation Strategy

### Refactor Safety First

1. Characterize existing normal and zen behavior before moving code.
2. Extract pure helpers first (`reader-preferences.ts`, `reader-search.ts`, `reader-navigation.ts`).
3. Extract hooks next (`reader-persistence.ts`, `reader-mode-state.ts`, `reader-selection-state.ts`, `reader-preference-state.ts`).
4. Split UI panels last, keeping compatibility barrels until all imports are stable.
5. Run targeted tests at every checkpoint.

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational refactor.
3. Complete Phase 3: US1 compact comfort controls.
4. **Stop and validate** immediate application plus continuity-safe behavior.
5. Demo the normal-mode reader preferences slice before persistence and zen polish expand the surface.

### Incremental Delivery

1. Setup + Foundational create a stable shared reader architecture.
2. Add **US1** for immediate calm comfort controls.
3. Add **US2** for persistence and restore precedence.
4. Add **US3** for zen/normal coherence and zen UX cleanup.
5. Finish with full validation and manual smoke checks.

### Parallel Team Strategy

1. Developer A: pure helper extraction and unit tests.
2. Developer B: integration characterization tests and user-story regressions.
3. Developer C: panel/chrome split and zen UX cleanup after helper APIs stabilize.
4. Rejoin for full validation, docs, and smoke testing.

---

## Notes

- This is a refactor-first delivery plan: do not add more reader mode branches before Phase 2 is green.
- `ReaderPreferencesV1` remains the canonical persisted payload under `view_preferences.reader_preferences_v1`.
- Normal and zen mode must consume the same preference state and handlers.
- Zen preferences must be non-blocking and calm; avoid a permanent popup/panel that steals the reading surface.
- Preference changes persist immediately, without `Save` / `Apply` buttons.
- Preference changes must preserve active search query/current match and saved places; selection popovers may close when reflow invalidates geometry.
- Current-book payload takes precedence over latest user-scoped defaults, and defaults are only a final fallback.
- Keep compatibility barrels only as migration aids; remove them in `T046` when safe.
