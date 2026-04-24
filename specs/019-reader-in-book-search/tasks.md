# Tasks: Reader In-Book Search

**Input**: Design documents from `/specs/019-reader-in-book-search/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/reader-search-ui.md`, `quickstart.md`

**Tests**: Tests are required for this feature because the specification and implementation plan explicitly call for test-first delivery and regression protection across normal/zen continuity flows.

**Organization**: Tasks are grouped by user story so each story can be implemented, verified, and delivered independently.

## Phase 1: Setup (Shared Test Scaffolding)

**Purpose**: Prepare the existing frontend test surfaces for in-book search work.

- [ ] T001 [P] Add shared plain-text and rich-text reader search fixtures in `frontend/tests/integration/content-item-reader.spec.ts`
- [ ] T002 [P] Add reader search unit-test scaffolding for helper coverage in `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T003 [P] Add reader search integration-test scaffolding for continuity flows in `frontend/tests/integration/personalization-flow.spec.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Establish the shared search state and helper substrate required by all reader search stories.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [ ] T004 Define `ReaderSearchSession`, `SearchableBlock`, `MatchResult`, and `SearchPresentationState` primitives in `frontend/components/reader/reader-state.ts`
- [ ] T005 [P] Implement query normalization, searchable-block extraction, and excerpt-builder helpers in `frontend/components/reader/reader-state.ts`
- [ ] T006 [P] Implement boundary-aware match navigation and active-result derivation helpers in `frontend/components/reader/reader-state.ts`
- [ ] T007 Implement shared search-session orchestration and exposed search actions in `frontend/components/reader/reader-view-state.ts`

**Checkpoint**: Shared reader search substrate is ready; user story work can proceed.

---

## Phase 3: User Story 1 - Найти нужное место внутри текущей книги (Priority: P1) 🎯 MVP

**Goal**: Let the reader submit a query inside the current book, see count/no-results state, and land on the first match without leaving the reading flow.

**Independent Test**: Open a plain-text and an HTML-backed book, submit a query via `Enter` or search button, verify total matches or zero-results messaging, and confirm successful queries jump to the first match.

### Tests for User Story 1 ⚠️

- [ ] T008 [P] [US1] Add unit tests for query normalization, whitespace-only idle state, plain-text matching, and inline-markup matching in `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T009 [P] [US1] Add integration tests for explicit submit, first-result auto-jump, and zero-results behavior in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 1

- [ ] T010 [US1] Implement submitted-query lifecycle, idle/results/no-results state, and first-match auto-selection in `frontend/components/reader/reader-view-state.ts`
- [ ] T011 [P] [US1] Implement searchable corpus discovery and match-result construction in `frontend/components/reader/reader-state.ts`
- [ ] T012 [US1] Implement compact search input, submit controls, and count/no-results presentation in `frontend/components/reader/reader-panels.tsx`
- [ ] T013 [US1] Wire search chrome and initial active-match navigation into normal and zen layouts in `frontend/components/reader/reader-view.tsx`
- [ ] T014 [US1] Add calm search highlight and search-status styling in `frontend/app/globals.css`

**Checkpoint**: User Story 1 is independently functional for finding matches and entering the first result context.

---

## Phase 4: User Story 2 - Перемещаться между найденными совпадениями (Priority: P1)

**Goal**: Let the reader move through results with previous/next controls, pick a result from the compact list, and always understand the active match.

**Independent Test**: Run a query with multiple matches, navigate with `previous`/`next`, jump from the result list, and verify boundary feedback plus active highlight updates.

### Tests for User Story 2 ⚠️

- [ ] T015 [P] [US2] Add unit tests for previous/next transitions, boundary states, and direct-result targeting in `frontend/tests/unit/reader-page-navigation.spec.ts`
- [ ] T016 [P] [US2] Add integration tests for result-list jumps, boundary messaging, and active-highlight updates in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 2

- [ ] T017 [US2] Implement previous-match, next-match, and direct-jump actions over the ordered `MatchResult[]` set in `frontend/components/reader/reader-view-state.ts`
- [ ] T018 [P] [US2] Implement the compact scrollable results list with active-result affordances in `frontend/components/reader/reader-panels.tsx`
- [ ] T019 [US2] Route search jumps through canonical locator and page-first reconciliation in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-state.ts`
- [ ] T020 [US2] Sync active match highlighting and visible reader context updates in `frontend/components/reader/reader-view.tsx`

**Checkpoint**: User Story 2 is independently functional for multi-result navigation and direct jumping.

---

## Phase 5: User Story 3 - Искать, не ломая continuity и спокойный reader UX (Priority: P2)

**Goal**: Preserve search context across normal/zen mode switching, keep clear vs hide behavior predictable, and protect selection, saved places, and canonical progress semantics.

**Independent Test**: Start a search, switch between normal and zen mode, use selection and saved places, clear or hide search, and verify the current reading position and progress remain correct.

### Tests for User Story 3 ⚠️

- [ ] T021 [P] [US3] Add integration tests for normal/zen persistence, clear-vs-hide behavior, and saved-places/selection coexistence in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T022 [P] [US3] Add regression coverage for reflow recomputation and progress continuity in `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/tests/unit/reader-page-navigation.spec.ts`

### Implementation for User Story 3

- [ ] T023 [US3] Persist session-scoped search state across normal/zen mode changes and reader re-renders in `frontend/components/reader/reader-view-state.ts`
- [ ] T024 [US3] Implement clear-query vs hide-search behavior and stale-highlight cleanup in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-view.tsx`
- [ ] T025 [US3] Preserve selection popover, saved places, and page/progress semantics with active search in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-panels.tsx`
- [ ] T026 [US3] Recompute match targeting after viewport or typography reflow without changing canonical reading position in `frontend/components/reader/reader-state.ts` and `frontend/components/reader/reader-view-state.ts`

**Checkpoint**: User Story 3 is independently functional and continuity-safe across reader modes and adjacent interactions.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final refinements, documentation sync, and validation across all user stories.

- [ ] T027 [P] Polish compact search copy, spacing, and boundary labels in `frontend/components/reader/reader-panels.tsx` and `frontend/app/globals.css`
- [ ] T028 [P] Update implementation-specific smoke steps and validation notes in `specs/019-reader-in-book-search/quickstart.md`
- [ ] T029 Validate the full reader search slice against `frontend/tests/unit/reader-page-navigation.spec.ts`, `frontend/tests/integration/content-item-reader.spec.ts`, and `frontend/tests/integration/personalization-flow.spec.ts`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; can start immediately.
- **Phase 2: Foundational** — depends on Phase 1; blocks all user stories.
- **Phase 3: US1** — depends on Phase 2; defines the MVP search flow.
- **Phase 4: US2** — depends on Phase 2 and builds naturally on US1 search results, but remains independently testable once the shared substrate exists.
- **Phase 5: US3** — depends on Phase 2 and validates compatibility over the search flows delivered in US1 and US2.
- **Phase 6: Polish** — depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: starts after Foundational; no dependency on other stories.
- **US2 (P1)**: starts after Foundational, but benefits from US1 match construction and initial chrome wiring.
- **US3 (P2)**: starts after Foundational and should be completed after the core search interactions from US1/US2 exist.

### Within Each User Story

- Write tests first and confirm they fail before implementing.
- Extend shared helper/state logic before UI wiring that depends on it.
- Complete reader orchestration before styling polish.
- Validate each story independently before moving to the next priority.

---

## Parallel Opportunities

- `T001`, `T002`, and `T003` can run in parallel because they touch separate test files.
- `T005` and `T006` can run in parallel once `T004` defines the shared types.
- Within US1, `T008` and `T009` can run in parallel, and `T011` can proceed in parallel with UI work after `T010` stabilizes the state contract.
- Within US2, `T015` and `T016` can run in parallel, and `T018` can proceed in parallel with `T019` once `T017` defines navigation actions.
- Within US3, `T021` and `T022` can run in parallel, and `T024`/`T025` can be split once `T023` establishes session persistence.
- In Polish, `T027` and `T028` can run in parallel before final validation in `T029`.

---

## Parallel Example: User Story 1

```bash
# Launch the US1 test tasks together:
Task: "Add unit tests for query normalization, whitespace-only idle state, plain-text matching, and inline-markup matching in frontend/tests/unit/reader-page-navigation.spec.ts"
Task: "Add integration tests for explicit submit, first-result auto-jump, and zero-results behavior in frontend/tests/integration/content-item-reader.spec.ts"

# After state contract is clear, split helper and UI work:
Task: "Implement searchable corpus discovery and match-result construction in frontend/components/reader/reader-state.ts"
Task: "Implement compact search input, submit controls, and count/no-results presentation in frontend/components/reader/reader-panels.tsx"
```

## Parallel Example: User Story 2

```bash
# Launch US2 regression coverage together:
Task: "Add unit tests for previous/next transitions, boundary states, and direct-result targeting in frontend/tests/unit/reader-page-navigation.spec.ts"
Task: "Add integration tests for result-list jumps, boundary messaging, and active-highlight updates in frontend/tests/integration/content-item-reader.spec.ts"

# Then split navigation UI and locator wiring:
Task: "Implement the compact scrollable results list with active-result affordances in frontend/components/reader/reader-panels.tsx"
Task: "Route search jumps through canonical locator and page-first reconciliation in frontend/components/reader/reader-view-state.ts and frontend/components/reader/reader-state.ts"
```

## Parallel Example: User Story 3

```bash
# Launch US3 compatibility coverage together:
Task: "Add integration tests for normal/zen persistence, clear-vs-hide behavior, and saved-places/selection coexistence in frontend/tests/integration/personalization-flow.spec.ts"
Task: "Add regression coverage for reflow recomputation and progress continuity in frontend/tests/integration/content-item-reader.spec.ts and frontend/tests/unit/reader-page-navigation.spec.ts"

# Then split continuity wiring and interaction safeguards:
Task: "Implement clear-query vs hide-search behavior and stale-highlight cleanup in frontend/components/reader/reader-view-state.ts and frontend/components/reader/reader-view.tsx"
Task: "Preserve selection popover, saved places, and page/progress semantics with active search in frontend/components/reader/reader-view-state.ts and frontend/components/reader/reader-panels.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational.
3. Complete Phase 3: User Story 1.
4. **Stop and validate** the explicit-submit, first-match, and zero-results flows in both plain-text and HTML books.
5. Demo/deploy the MVP search entrypoint if desired.

### Incremental Delivery

1. Setup + Foundational establish the reusable search substrate.
2. US1 delivers searchable current-book discovery.
3. US2 adds high-value navigation and direct result jumping.
4. US3 hardens continuity, mode switching, and adjacent reader interactions.
5. Polish consolidates copy, smoke steps, and final validation.

### Parallel Team Strategy

1. One developer can own shared search helpers in `reader-state.ts` while another prepares tests in `frontend/tests/unit/reader-page-navigation.spec.ts` and `frontend/tests/integration/content-item-reader.spec.ts`.
2. After Foundational is complete:
   - Developer A: US1 search state + entry chrome
   - Developer B: US2 result navigation + list affordances
   - Developer C: US3 continuity and compatibility hardening
3. Rejoin for cross-cutting polish and final validation.

---

## Notes

- `[P]` tasks touch different files or naturally separable concerns and can be parallelized.
- Test tasks are intentionally included because the spec and plan require test-first, regression-safe delivery.
- `ReaderSearchSession`, `SearchableBlock`, and `MatchResult` are treated as shared foundational entities because they serve every user story.
- The canonical reader locator remains the source of truth throughout implementation; search tasks must not introduce a competing persisted position model.
- Keep the first slice bounded to explicit-submit, book-scoped, session-scoped search with no regex, fuzzy, morphology, or cross-book behavior.
