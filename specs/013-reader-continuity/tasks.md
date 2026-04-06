# Tasks: Reader Continuity

**Input**: Design documents from `/specs/013-reader-continuity/`
**Prerequisites**: `plan.md`, `spec.md`, `implementation-outline.md`

**Tests**: This feature is explicitly contract-driven and test-backed, so every user story includes backend and/or frontend regression coverage for first-open, resume, fallback, and user-isolation behavior.

**Organization**: Tasks are grouped by user story so each slice can be implemented, tested, and demonstrated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare continuity-specific test and contract surfaces before changing reader semantics.

- [X] T001 Seed continuity-focused backend and frontend regression cases in `backend/tests/test_personalization_api.py`, `backend/tests/test_reader_api.py`, `frontend/tests/integration/content-item-reader.spec.ts`, and `frontend/tests/integration/personalization-flow.spec.ts`
- [X] T002 [P] Align continuity-oriented payload placeholders and helper signatures in `backend/app/schemas/personalization.py`, `frontend/lib/types/personalization.ts`, `frontend/lib/types/reader.ts`, `frontend/lib/api/personalization.ts`, and `frontend/lib/server/personalization.ts`

**Checkpoint**: Test and contract surfaces are ready for foundational continuity work.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build the shared semantics and contract foundation that all continuity stories depend on.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [X] T003 Implement shared meaningful-locator and weak-default-update decision helpers in `backend/app/services/personalization.py`
- [X] T004 [P] Extend continuity-friendly DTO and route behavior for `/api/v1/me/context` and `/api/v1/me/content-items/{id}/reader-state` in `backend/app/schemas/personalization.py`, `backend/app/api/routes/me.py`, `frontend/lib/types/personalization.ts`, `frontend/lib/api/personalization.ts`, and `frontend/lib/server/personalization.ts`
- [X] T005 [P] Add shared reader-side continuity parsing and fallback helpers in `frontend/components/reader/reader-view.tsx` and `frontend/lib/types/reader.ts`

**Checkpoint**: Continuity semantics and shared payload contracts are stable; user-story work can proceed in priority order.

---

## Phase 3: User Story 1 - Возврат к книге с правильного места (Priority: P1) 🎯 MVP

**Goal**: Let an authenticated reader reopen a previously started book and resume from the last meaningful place instead of falling back to a cold default start.

**Independent Test**: Save reader state for a book, reopen the same reader, and verify that the saved meaningful locator is restored while a weak default mount does not clobber it.

### Tests for User Story 1

- [X] T006 [P] [US1] Add backend coverage for saved resume, weak-default protection, and safe locator fallback in `backend/tests/test_personalization_api.py` and `backend/tests/test_reader_api.py`
- [X] T007 [P] [US1] Add frontend coverage for persisted reader-state hydration and resume behavior in `frontend/tests/integration/content-item-reader.spec.ts`

### Implementation for User Story 1

- [X] T008 [US1] Harden `save_reader_state(...)` so weak default updates do not degrade a stronger saved state in `backend/app/services/personalization.py`
- [X] T009 [US1] Hydrate reader position from persisted state before applying a default locator in `frontend/components/reader/reader-view.tsx`
- [X] T010 [US1] Persist location/progress only on meaningful reader movement or progress changes in `frontend/components/reader/reader-view.tsx`, `frontend/lib/api/personalization.ts`, and `frontend/lib/server/personalization.ts`

**Checkpoint**: Reader reliably restores the last meaningful place and no longer resets continuity on mount.

---

## Phase 4: User Story 2 - Ясный current reading context на пользовательских поверхностях (Priority: P1)

**Goal**: Show continuity as visible product behavior through an obvious resume CTA and compact current-context summary on `/me` and/or reader surfaces.

**Independent Test**: With an unfinished book in personal state, the user sees an obvious `Продолжить чтение` flow plus concise context (progress, last opened, current place hint where available) without digging through generic history.

### Tests for User Story 2

- [X] T011 [P] [US2] Add backend coverage for continuity-friendly `continue_reading` ordering and current-context fields in `backend/tests/test_personalization_api.py`
- [X] T012 [P] [US2] Add frontend coverage for resume CTA and current-context rendering in `frontend/tests/integration/personalization-flow.spec.ts` and `frontend/tests/integration/home-hub.spec.ts`

### Implementation for User Story 2

- [X] T013 [US2] Extend personal-context aggregation with continuity-friendly summary signals in `backend/app/services/personalization.py` and `backend/app/schemas/personalization.py`
- [X] T014 [P] [US2] Render resume CTA and compact continuity cards on the personal hub in `frontend/components/app/personal-context.tsx` and `frontend/app/me/page.tsx`
- [X] T015 [P] [US2] Add a compact current-reading-context block to the reader surface in `frontend/components/reader/reader-view.tsx`

**Checkpoint**: Continuity is visible and actionable, not just stored in the backend.

---

## Phase 5: User Story 3 - Надёжная semantics reader state для будущих reader-фич (Priority: P2)

**Goal**: Make reader-state semantics safe enough to support follow-up slices such as zen mode, annotations, and refined history without redesigning persistence.

**Independent Test**: Across multiple books and users, continuity state remains isolated, fallback-safe, and consistent for first-open, resumed, and completed-book scenarios.

### Tests for User Story 3

- [X] T016 [P] [US3] Add backend regression coverage for user isolation, completed-book reopen behavior, and continuity-safe fallback rules in `backend/tests/test_personalization_api.py` and `backend/tests/test_reader_api.py`
- [X] T017 [P] [US3] Add frontend regression coverage for first-open/no-saved-state UX and no-false-resume behavior in `frontend/tests/integration/content-item-reader.spec.ts` and `frontend/tests/integration/personalization-flow.spec.ts`

### Implementation for User Story 3

- [X] T018 [US3] Normalize continuity-oriented locator and view-preference payloads across backend and frontend in `backend/app/schemas/personalization.py`, `frontend/lib/types/personalization.ts`, and `frontend/lib/types/reader.ts`
- [X] T019 [US3] Implement safe first-open and completed-book fallback behavior in `backend/app/services/personalization.py` and `backend/app/api/routes/me.py`
- [X] T020 [US3] Refine first-open / no-saved-state UX and fallback messaging in `frontend/components/reader/reader-view.tsx` and `frontend/components/app/personal-context-empty-state.tsx`

**Checkpoint**: Continuity semantics are stable enough to become the substrate for follow-up reader slices.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Finish documentation, smoke validation, and cross-story cleanup.

- [X] T021 [P] Update continuity documentation and manual smoke flow in `specs/013-reader-continuity/quickstart.md`, `docs/mvp.md`, and `frontend/README.md`
- [X] T022 Run continuity validation and record final backend/frontend verification commands in `specs/013-reader-continuity/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks every user story.
- **Phase 3–5: User Stories** — all depend on Phase 2.
- **Phase 6: Polish** — depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)** — starts immediately after Foundational and is the recommended MVP slice.
- **US2 (P1)** — starts after Foundational; recommended after US1 so visible continuity UX is built on stable resume semantics.
- **US3 (P2)** — starts after Foundational, but is safest after US1 and US2 because it hardens the same semantics those stories expose.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1** to make resume behavior trustworthy
4. Deliver **US2** to make continuity visible and actionable in the UI
5. Deliver **US3** to harden fallback/isolation semantics for future reader slices
6. Finish Polish

---

## Parallel Opportunities

### Phase 1

- `T002` can run in parallel with `T001` once the target continuity fields are agreed.

### Phase 2

- `T004` and `T005` can run in parallel once the shared decision rules in `T003` are frozen.

### User Story 1

- `T006` and `T007` can run in parallel.

### User Story 2

- `T011` and `T012` can run in parallel.
- `T014` and `T015` can run in parallel after `T013` freezes the summary shape.

### User Story 3

- `T016` and `T017` can run in parallel.

---

## Parallel Example: User Story 1

```text
Task: T006 Add backend coverage for saved resume, weak-default protection, and safe locator fallback in backend/tests/test_personalization_api.py and backend/tests/test_reader_api.py
Task: T007 Add frontend coverage for persisted reader-state hydration and resume behavior in frontend/tests/integration/content-item-reader.spec.ts
```

## Parallel Example: User Story 2

```text
Task: T011 Add backend coverage for continuity-friendly continue_reading ordering and current-context fields in backend/tests/test_personalization_api.py
Task: T012 Add frontend coverage for resume CTA and current-context rendering in frontend/tests/integration/personalization-flow.spec.ts and frontend/tests/integration/home-hub.spec.ts
Task: T014 Render resume CTA and compact continuity cards on the personal hub in frontend/components/app/personal-context.tsx and frontend/app/me/page.tsx
Task: T015 Add a compact current-reading-context block to the reader surface in frontend/components/reader/reader-view.tsx
```

## Parallel Example: User Story 3

```text
Task: T016 Add backend regression coverage for user isolation, completed-book reopen behavior, and continuity-safe fallback rules in backend/tests/test_personalization_api.py and backend/tests/test_reader_api.py
Task: T017 Add frontend regression coverage for first-open/no-saved-state UX and no-false-resume behavior in frontend/tests/integration/content-item-reader.spec.ts and frontend/tests/integration/personalization-flow.spec.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. Validate saved-resume and anti-reset behavior independently
5. Demo or ship the continuity MVP before expanding UI polish

### Incremental Delivery

1. Build the shared continuity contract/semantics foundation once
2. Ship **US1** to make resume behavior trustworthy
3. Ship **US2** to expose continuity visibly in the user experience
4. Ship **US3** to harden continuity for future reader slices
5. Finish documentation and smoke validation in Phase 6

### Parallel Team Strategy

1. Pair on Setup + Foundational until continuity rules and payloads are stable
2. Then split by slice:
   - Developer A: US1 saved-resume semantics and reader hydration
   - Developer B: US2 personal-context and reader continuity UX
   - Developer C: US3 fallback, first-open, and isolation hardening
3. Rejoin for final docs and validation

---

## Notes

- `[P]` tasks are limited to separate files or payload-freeze boundaries.
- This slice intentionally excludes annotations, highlights, statistics, zen mode, and Lyceum interactions.
- `UserReaderState` remains the canonical persistence substrate; browser-local fallback must never become the primary source of truth.
- The recommended MVP scope is **US1 only** after Setup + Foundational, with **US2** as the immediate next delivery step.
