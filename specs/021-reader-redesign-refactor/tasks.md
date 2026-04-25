# Tasks: Reader Redesign & Refactor

**Input**: Design documents from `/specs/021-reader-redesign-refactor/`  
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/reader-mode-contract.md`

**Tests**: Required. This is a regression-prone reader refactor; tests are not optional.

**Organization**: Tasks are grouped by user story and ordered to keep behavior-preserving extraction separate from UX redesign.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel because it touches different files or independent validation surfaces
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`) for user-story phases only
- Every task includes exact repository-relative file paths

---

## Phase 1: Setup (Baseline & Scope Separation)

**Purpose**: Make the refactor start from a stable baseline and keep it separate from `020-reader-preferences-v1`.

- [ ] T001 Confirm `020-reader-preferences-v1` is merged or selected as the baseline before changing reader internals in `specs/021-reader-redesign-refactor/quickstart.md`
- [ ] T002 [P] Add refactor scope notes and non-goals in `specs/021-reader-redesign-refactor/spec.md`
- [ ] T003 [P] Add reader mode behavior contract notes in `specs/021-reader-redesign-refactor/contracts/reader-mode-contract.md`

**Checkpoint**: Refactor scope is explicit and separated from preferences v1.

---

## Phase 2: Foundational Characterization (Blocking)

**Purpose**: Freeze behavior before moving code.

**⚠️ CRITICAL**: Do not extract modules until these tests exist.

- [ ] T004 [P] [US1] Add normal-mode characterization coverage for current-position footer, utility toolbar, preferences trigger, page navigation, search and saved places in `frontend/tests/integration/content-item-reader.spec.ts`
- [ ] T005 [P] [US1] Add zen-mode characterization coverage for enter/exit, keyboard/page zones, search, saved places, and no blocking preferences popup in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T006 [P] [US1] Add unit coverage for reader preference, search, navigation and saved-place helper behavior before extraction in `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T007 [US1] Run targeted reader characterization tests from `frontend/package.json` against `frontend/tests/integration/content-item-reader.spec.ts`, `frontend/tests/integration/personalization-flow.spec.ts`, and `frontend/tests/unit/reader-page-navigation.spec.ts`

**Checkpoint**: Existing reader behavior is protected by tests.

---

## Phase 3: User Story 1 - Получить предсказуемую читалку без регрессий (Priority: P1) 🎯 MVP

**Goal**: Ensure regressions in normal/zen mode, locator, search, saved places and page navigation are caught early.

**Independent Test**: Targeted reader tests fail on intentional behavior drift and pass on the current baseline.

### Implementation for User Story 1

- [ ] T008 [US1] Stabilize normal-mode test selectors and accessible labels in `frontend/components/reader/reader-view.tsx` and `frontend/components/reader/reader-panels.tsx`
- [ ] T009 [US1] Stabilize zen-mode test selectors and accessible labels in `frontend/components/reader/reader-view.tsx` and `frontend/components/reader/reader-panels.tsx`
- [ ] T010 [US1] Ensure characterization tests assert preserved active search/current match and saved places in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T011 [US1] Validate User Story 1 with targeted reader tests from `frontend/package.json`

**Checkpoint**: Reader regression safety net is in place before structural refactor.

---

## Phase 4: User Story 2 - Разделить reader на устойчивые модули (Priority: P1)

**Goal**: Reduce coupling by splitting reader helpers, hooks and UI panels into focused modules without changing public behavior.

**Independent Test**: Typecheck, lint and targeted reader tests pass after each extraction group.

### Tests for User Story 2

- [ ] T012 [P] [US2] Add import-level regression coverage for extracted preference/navigation/search helpers in `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T013 [P] [US2] Add integration regression coverage that module extraction preserves normal and zen behavior in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 2

- [ ] T014 [US2] Extract reader preference constants, coercion, normalization, equality, and serialization from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-preferences.ts`
- [ ] T015 [US2] Extract reader search session and DOM highlight helpers from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-search.ts`
- [ ] T016 [US2] Extract locator, progress, page metrics, resume target and saved-place helpers from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-navigation.ts`
- [ ] T017 [US2] Extract hydrate/persist/resume/active-section hooks from `frontend/components/reader/reader-state.ts` into new `frontend/components/reader/reader-persistence.ts`
- [ ] T018 [US2] Convert `frontend/components/reader/reader-state.ts` into a temporary compatibility barrel for extracted helper modules
- [ ] T019 [US2] Extract normal/zen switching, front-matter visibility, body overflow and scroll restore from `frontend/components/reader/reader-view-state.ts` into new `frontend/components/reader/reader-mode-state.ts`
- [ ] T020 [US2] Extract selection capture, popover dismissal and selection feedback from `frontend/components/reader/reader-view-state.ts` into new `frontend/components/reader/reader-selection-state.ts`
- [ ] T021 [US2] Extract immediate preference save and optimistic rollback orchestration from `frontend/components/reader/reader-view-state.ts` into new `frontend/components/reader/reader-preference-state.ts`
- [ ] T022 [US2] Refactor `frontend/components/reader/reader-view-state.ts` to compose focused hooks while preserving the return shape used by `frontend/components/reader/reader-view.tsx`
- [ ] T023 [US2] Split toolbar and search/preference chrome from `frontend/components/reader/reader-panels.tsx` into new `frontend/components/reader/reader-toolbar.tsx` and `frontend/components/reader/reader-preferences-panel.tsx`
- [ ] T024 [US2] Split reading surface and selection popover from `frontend/components/reader/reader-panels.tsx` into new `frontend/components/reader/reader-reading-surface.tsx`
- [ ] T025 [US2] Split sidebar/navigation/saved-places/Lyceum/personal-copy cards from `frontend/components/reader/reader-panels.tsx` into new `frontend/components/reader/reader-sidebar-panels.tsx`
- [ ] T026 [US2] Convert `frontend/components/reader/reader-panels.tsx` into a temporary compatibility barrel for split panel modules
- [ ] T027 [US2] Validate User Story 2 with `npm run typecheck`, `npm run lint`, and targeted reader tests from `frontend/package.json`

**Checkpoint**: Reader internals are modular and behavior remains stable.

---

## Phase 5: User Story 3 - Сделать zen UX спокойным и согласованным с normal mode (Priority: P2)

**Goal**: Make zen mode text-first, compact and coherent with normal mode over the same reader model.

**Independent Test**: Enter zen, use compact controls/search/saved places/page navigation, exit zen and verify locator/search/saved places remain coherent.

### Tests for User Story 3

- [ ] T028 [P] [US3] Add integration regressions for normal↔zen preference coherence and no split-brain text scale in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T029 [P] [US3] Add zen UX regressions for non-blocking preferences access, exit behavior, page zones, search preservation and saved-places preservation in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 3

- [ ] T030 [US3] Redesign zen preferences access as compact toolbar-triggered or collapsible chrome in `frontend/components/reader/reader-toolbar.tsx`, `frontend/components/reader/reader-preferences-panel.tsx`, and `frontend/components/reader/reader-view.tsx`
- [ ] T031 [US3] Route zen and normal preference controls through the same handlers and same `ReaderPreferencesV1` state in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-preference-state.ts`
- [ ] T032 [US3] Replace remaining `zenFontScale` naming with shared `textScale` naming in `frontend/components/reader/reader-view.tsx`, `frontend/components/reader/reader-view-state.ts`, and `frontend/components/reader/reader-reading-surface.tsx`
- [ ] T033 [US3] Remove mode-specific text-size data attributes in favor of shared `data-reader-text-scale` mapping in `frontend/components/reader/reader-reading-surface.tsx` and `frontend/app/globals.css`
- [ ] T034 [US3] Keep mode switching continuity-safe for active search/current match, saved places, current locator and page-first navigation in `frontend/components/reader/reader-mode-state.ts`, `frontend/components/reader/reader-search.ts`, and `frontend/components/reader/reader-navigation.ts`
- [ ] T035 [US3] Validate zen/normal parity with targeted reader tests from `frontend/package.json`

**Checkpoint**: Zen mode is calm, non-blocking and coherent with normal mode.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Remove migration leftovers, document the final module map and run full validation.

- [ ] T036 [P] Update final reader module map and smoke instructions in `specs/021-reader-redesign-refactor/quickstart.md` and `docs/frontend-ui-baseline.md`
- [ ] T037 Remove temporary compatibility barrel exports if all imports migrated cleanly in `frontend/components/reader/reader-state.ts` and `frontend/components/reader/reader-panels.tsx`
- [ ] T038 [P] Run full frontend validation from `frontend/package.json`: `npm run typecheck`, `npm run lint`, and `npm run test`
- [ ] T039 Perform manual smoke validation from `specs/021-reader-redesign-refactor/quickstart.md` against `frontend/app/items/[id]/read/page.tsx`, `frontend/components/reader/reader-view.tsx`, and `frontend/components/reader/reader-reading-surface.tsx`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies.
- **Phase 2: Foundational Characterization** — depends on Phase 1 and blocks extraction.
- **Phase 3: US1** — depends on Phase 2 and is the MVP safety net.
- **Phase 4: US2** — depends on US1 and performs behavior-preserving extraction.
- **Phase 5: US3** — depends on US2 and redesigns zen UX after architecture stabilizes.
- **Phase 6: Polish** — depends on all selected stories.

### User Story Dependencies

- **US1 (P1)**: Required first.
- **US2 (P1)**: Requires US1 tests to protect extraction.
- **US3 (P2)**: Requires US2 modular boundaries to avoid more mode-specific branching.

## Parallel Opportunities

- `T002` and `T003` can run in parallel.
- `T004`, `T005`, and `T006` can run in parallel.
- `T012` and `T013` can run in parallel.
- `T014`, `T015`, and `T016` can be prepared in parallel, then integrated through `T018`.
- `T019`, `T020`, and `T021` can be prepared in parallel after helper boundaries stabilize.
- `T023`, `T024`, and `T025` can be prepared in parallel, then integrated through `T026`.
- `T028` and `T029` can run in parallel.
- `T036` and `T038` can run in parallel before manual smoke `T039`.

---

## Parallel Example: User Story 2

```text
Task: "Extract reader preference constants, coercion, normalization, equality, and serialization from frontend/components/reader/reader-state.ts into new frontend/components/reader/reader-preferences.ts"
Task: "Extract reader search session and DOM highlight helpers from frontend/components/reader/reader-state.ts into new frontend/components/reader/reader-search.ts"
Task: "Extract locator, progress, page metrics, resume target and saved-place helpers from frontend/components/reader/reader-state.ts into new frontend/components/reader/reader-navigation.ts"
```

## Parallel Example: User Story 3

```text
Task: "Add integration regressions for normal↔zen preference coherence and no split-brain text scale in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Add zen UX regressions for non-blocking preferences access, exit behavior, page zones, search preservation and saved-places preservation in frontend/tests/integration/content-item-reader.spec.ts"
```

---

## Implementation Strategy

### Merge 020 First

1. Finish and merge `020-reader-preferences-v1`.
2. Start `021-reader-redesign-refactor` from the merged baseline.
3. Keep redesign commits separate from preferences v1 behavior.

### MVP First

1. Phase 1 + Phase 2 + US1.
2. Stop and validate targeted reader tests.
3. Only then begin module extraction.

### Safe Refactor Sequence

1. Pure helpers.
2. Persistence/mode/selection/preference hooks.
3. UI panel split.
4. Zen UX redesign.
5. Compatibility cleanup.

## Notes

- This spec intentionally avoids new backend persistence work.
- Do not add more mode-specific reader branches before US2 is complete.
- Zen redesign must reduce chrome, not add another settings cockpit.
- Compatibility barrels are temporary migration aids, not the final architecture.
