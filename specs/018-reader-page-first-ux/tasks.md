# Tasks: Reader Page-First UX

**Input**: Design documents from `/specs/018-reader-page-first-ux/`  
**Prerequisites**: `spec.md`, `plan.md`, `implementation-outline.md`

**Tests**: Фича interaction-heavy и continuity-sensitive, поэтому каждый story-блок включает regression coverage для keyboard navigation, mode switching, page/progress rendering и compatibility with saved places / selection.

**Organization**: Tasks grouped by user story and ordered so zen-mode page-first delivery can land first without forcing an all-at-once rewrite.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes exact file path(s) to change

## Phase 1: Setup (Shared Test & State Surfaces)

**Purpose**: Prepare test scaffolding and shared state hooks before page-navigation behavior lands.

- [ ] T001 Seed page-navigation regression cases in `frontend/tests/integration/personalization-flow.spec.ts`, `frontend/tests/integration/content-item-reader.spec.ts`, and a new focused test file if needed under `frontend/tests/unit/`
- [ ] T002 [P] Audit and align reader state helper exports in `frontend/components/reader/reader-state.ts`, `frontend/components/reader/reader-view-state.ts`, `frontend/components/reader/reader-view.tsx`, and `frontend/components/reader/reader-panels.tsx`

**Checkpoint**: Test surfaces and shared helper boundaries are ready.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build the shared runtime model that both zen and normal modes depend on.

**⚠️ CRITICAL**: No user-story delivery should proceed until this phase is complete.

- [ ] T003 Implement `ViewportPageMap`-style helpers and boundary calculation in `frontend/components/reader/reader-state.ts`
- [ ] T004 [P] Add shared page navigation actions (`nextPage`, `prevPage`, current viewport page resolution, remap helpers) in `frontend/components/reader/reader-state.ts`
- [ ] T005 [P] Integrate page navigation into the main reading-position state machine in `frontend/components/reader/reader-view-state.ts`
- [ ] T006 Harden resize/font-scale/remap behavior so viewport pages remain derived from canonical locator in `frontend/components/reader/reader-view-state.ts`

**Checkpoint**: Reader can move page-by-page programmatically inside the current scroll container and still reconcile with persistence.

---

## Phase 3: User Story 1 - Листание как основной способ чтения в zen mode (Priority: P1) 🎯 MVP

**Goal**: Make zen mode a genuine page-first reading surface.

**Independent Test**: Open zen mode, navigate by page using keyboard and pointer/tap affordances, then reopen the book and verify continuity remains correct.

### Tests for User Story 1

- [ ] T007 [P] [US1] Add zen-focused keyboard navigation tests in `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T008 [P] [US1] Add/extend unit coverage for page action helpers in `frontend/tests/unit/reader-page-navigation.spec.ts`

### Implementation for User Story 1

- [ ] T009 [US1] Add zen-specific keyboard handling for `ArrowLeft`, `ArrowRight`, `PageUp`, `PageDown`, `Space`, `Shift+Space`, while preserving `Escape`, in `frontend/components/reader/reader-view-state.ts`
- [ ] T010 [US1] Add click/tap navigation zones and selection-safe guards to the reading surface in `frontend/components/reader/reader-panels.tsx`
- [ ] T011 [US1] Update zen toolbar/status presentation to reflect page-first UX in `frontend/components/reader/reader-panels.tsx`, `frontend/components/reader/reader-view.tsx`, and `frontend/app/globals.css`

**Checkpoint**: Zen mode behaves like a page reader, not just a scroll reader inside a dialog.

---

## Phase 4: User Story 2 - Гибридный page-first UX в обычном reader mode (Priority: P1)

**Goal**: Add page-first navigation to the normal reader without losing exploratory scrolling.

**Independent Test**: Use next/prev page in normal mode, then scroll manually and confirm page/progress/current place stay consistent.

### Tests for User Story 2

- [ ] T012 [P] [US2] Add mixed page-navigation + scroll reconciliation tests in `frontend/tests/integration/content-item-reader.spec.ts`
- [ ] T013 [P] [US2] Add mode-switch continuity regressions for normal ↔ zen page position in `frontend/tests/integration/personalization-flow.spec.ts`

### Implementation for User Story 2

- [ ] T014 [US2] Add normal-mode page controls and shared keyboard wiring in `frontend/components/reader/reader-view.tsx` and `frontend/components/reader/reader-panels.tsx`
- [ ] T015 [US2] Reconcile manual scroll with current viewport page and progress updates in `frontend/components/reader/reader-view-state.ts`
- [ ] T016 [US2] Keep mode switching continuity-safe by remapping through canonical locator in `frontend/components/reader/reader-view-state.ts`

**Checkpoint**: Normal mode becomes hybrid page-first without losing its flexible workspace character.

---

## Phase 5: User Story 3 - Ясный reading status и современные navigation affordances (Priority: P2)

**Goal**: Make page-first UX legible and calm through clear status signals and polished controls.

**Independent Test**: In both modes, user can see current page/progress and infer how to move without extra help text or dashboard noise.

### Tests for User Story 3

- [ ] T017 [P] [US3] Add regression coverage for page/progress rendering in both modes in `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/tests/integration/personalization-flow.spec.ts`
- [ ] T018 [P] [US3] Add tests for interaction coexistence with saved places / selection UI in `frontend/tests/integration/personalization-flow.spec.ts`

### Implementation for User Story 3

- [ ] T019 [US3] Refine current reading status line for normal mode in `frontend/components/reader/reader-view.tsx` and `frontend/app/globals.css`
- [ ] T020 [US3] Refine compact progress/status treatment for zen mode in `frontend/components/reader/reader-panels.tsx` and `frontend/app/globals.css`
- [ ] T021 [US3] Ensure saved places, selection popover, and mark actions remain compatible with page-first navigation in `frontend/components/reader/reader-view-state.ts` and `frontend/components/reader/reader-panels.tsx`

**Checkpoint**: Page-first UX is understandable, compact, and regression-safe.

---

## Phase 6: Polish & Validation

**Purpose**: Finish docs, validation, and follow-up hooks.

- [ ] T022 [P] Update feature docs and smoke notes in `specs/018-reader-page-first-ux/implementation-outline.md` and `specs/018-reader-page-first-ux/plan.md` after implementation details stabilize
- [ ] T023 Run frontend validation (`npm run typecheck`, `npm run test`, `npm run lint`) and record final outcomes in the implementation notes or follow-up PR description

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks all user stories.
- **Phase 3–5: User Stories** — depend on Phase 2.
- **Phase 6: Polish** — depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)** — recommended first delivery slice and MVP.
- **US2 (P1)** — should follow once zen page-navigation primitives are stable.
- **US3 (P2)** — safest after US1 and US2 because it polishes the already working interaction model.

### Recommended Delivery Order

1. Setup
2. Foundational runtime page map + navigation primitives
3. **US1** zen page-first delivery
4. **US2** normal-mode hybrid delivery
5. **US3** status-line / affordance / compatibility polish
6. Validation and documentation cleanup

---

## Parallel Opportunities

### Phase 1

- `T002` can run in parallel with `T001` once the target reader files are confirmed.

### Phase 2

- `T004` and `T005` can run in parallel after `T003` freezes page-boundary model.

### User Story 1

- `T007` and `T008` can run in parallel.

### User Story 2

- `T012` and `T013` can run in parallel.

### User Story 3

- `T017` and `T018` can run in parallel.

---

## MVP Strategy

### MVP First (Zen mode first)

1. Complete Setup
2. Complete Foundational phase
3. Deliver **US1** for zen mode page-first reading
4. Validate continuity + page navigation regressions
5. Only then extend the model to normal mode

### Why this order

- zen mode is the cleanest surface for page-first behavior;
- it minimizes UI noise while validating the navigation model;
- it reduces the risk of entangling page-first work with every normal-mode affordance at once.

---

## Notes

- This slice deliberately avoids a full rendering-engine rewrite.
- The canonical persisted locator remains the source of truth; viewport pages stay derived runtime state.
- Follow-up work like `time left`, richer settings, and touch-gesture refinement should stay out of the first delivery unless the MVP proves stable.
