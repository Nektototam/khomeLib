# Implementation Plan: Reader Page-First UX

**Branch**: `[018-reader-page-first-ux]` | **Date**: 2026-04-22 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/018-reader-page-first-ux/spec.md`

## Summary

Сделать следующий reader slice поверх уже реализованного continuity foundation: перевести reader к **page-first navigation UX**, где листание становится primary interaction model, а прокрутка остаётся secondary fallback. Zen mode должен стать page-first по умолчанию, normal mode — гибридным, а persisted continuity должна продолжать опираться на canonical locator, а не на raw viewport page.

## Technical Context

**Language/Version**: TypeScript 5.8, React 19, Next.js 16, Node.js 22+  
**Primary Dependencies**: existing Next.js App Router frontend, React hooks/state, Vitest, current reader-state utilities; no new pagination engine planned for the first slice  
**Storage**: Existing backend/user-scoped `ReaderState` substrate with `paragraph_index`, `char_offset`, `chunk_offset`, `chunk_limit`; no schema changes required for the first implementation stage  
**Testing**: Vitest integration/unit tests plus manual browser smoke for normal and zen reader flows  
**Target Platform**: Desktop-first local browser reader with touch-friendly behavior as secondary target  
**Project Type**: Frontend-heavy product slice on top of an existing FastAPI + Next.js system  
**Performance Goals**: Page transitions and page-status updates should feel immediate in local deployment; viewport page recalculation should remain cheap enough for scroll/resize on typical long-form books  
**Constraints**: Keep calm/content-first UX, preserve selection/saved places/resume behavior, avoid hard switch to a brittle paginated rendering engine, remain compatible with both `text/plain` and `text/html` reader surfaces  
**Scale/Scope**: Small-home-library deployment, long-form reading sessions, modest device diversity, focus on correctness and reading comfort rather than multi-device sync complexity

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: The slice reuses existing local persisted reader state and introduces no external reading sync service.
- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: Although frontend-heavy, the slice directly changes visible user reading behavior and remains grounded in the existing persisted continuity model.
- **III. Persisted Ingestion Truth — ✅ PASS**: The page-first layer derives from already materialized reader content and canonical locators instead of inventing a separate persistence system.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: The plan requires explicit regression coverage for page navigation, mode switching, continuity-safe restore, and interaction compatibility.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The decision is intentionally evolutionary: page-navigation layer over scroll container, not a wholesale new rendering engine.

**Post-design re-check**: No constitution violations identified. The slice remains incremental and product-oriented.

## Project Structure

### Documentation (this feature)

```text
specs/018-reader-page-first-ux/
├── spec.md
├── plan.md
└── implementation-outline.md
```

### Source Code (repository root)

```text
frontend/
├── components/
│   └── reader/
│       ├── reader-panels.tsx
│       ├── reader-state.ts
│       ├── reader-view-state.ts
│       └── reader-view.tsx
├── app/
│   └── globals.css
└── tests/
    ├── integration/
    │   ├── content-item-reader.spec.ts
    │   └── personalization-flow.spec.ts
    └── unit/
        └── use-track-html-active-section.spec.ts
```

**Structure Decision**: This slice is intentionally frontend-first because the current backend persistence substrate is already sufficient. The main design work lies in interaction model, runtime page mapping, and regression-safe reader orchestration.

## Phase 0 Research Output

- Current reader already computes page/progress and precise locators, so the real missing layer is page-first interaction, not new persistence.
- Current zen keyboard handling only covers `Escape`; page navigation shortcuts do not yet exist.
- Reader currently derives live position from scroll, so page-first UX must be layered into the same state machine rather than bolted on beside it.
- The riskiest intersections are: selection gestures, saved places, mode switching, and viewport reflow after font-scale or resize changes.

## Phase 1 Design Output

- Freeze a two-profile model:
  - **Zen** = page-first by default
  - **Normal** = hybrid page-first + scroll fallback
- Define a derived `ViewportPageMap` concept and its boundary rules.
- Document that canonical persisted locator remains the source of truth while viewport pages are runtime-only.
- Confirm that no backend contract changes are required for the first delivery slice.

## Implementation Notes

1. **Build page-navigation primitives before UI polish**: add page-boundary calculation and explicit `next/prev page` helpers in `reader-state.ts` before wiring controls everywhere.
2. **Use a single effective reading-position state machine**: page navigation, scroll updates, and mode switching must resolve into one coherent reading position model inside `reader-view-state.ts`.
3. **Deliver zen mode first**: zen is the cleanest product surface for page-first UX and the lowest-noise place to validate the interaction model.
4. **Extend to normal mode as hybrid behavior**: after zen is stable, add the same navigation model to normal mode without removing free scroll.
5. **Protect selection and marks**: pointer/tap zones must not misfire during text selection, saved-place creation, or popover interactions.
6. **Keep continuity canonical**: always restore/persist canonical locator first and remap to viewport pages second.

## Risks and Mitigations

- **Risk**: viewport page mapping for rich HTML becomes too unstable.  
  **Mitigation**: use paragraph/block anchors and accept best-effort remapping instead of demanding pixel-perfect stable pages.
- **Risk**: page navigation and scroll compete for ownership of current position.  
  **Mitigation**: treat page navigation as explicit intent, scroll as passive reconciliation, and funnel both through one derived reading-position model.
- **Risk**: tap/click navigation conflicts with selection UX.  
  **Mitigation**: suppress page actions while a selection gesture is active and keep current selection guards intact.
- **Risk**: the slice grows into a rendering-engine rewrite.  
  **Mitigation**: explicitly stop at page-navigation-over-scroll for this feature and defer true fixed pagination to a later ADR/spec if it ever becomes necessary.
- **Risk**: mode switching introduces page drift that feels like lost progress.  
  **Mitigation**: remap via canonical locator and verify the result through mode-switch regressions.

## Validation Strategy

### Automated validation

From `frontend/`:

- `npm run typecheck`
- `npm run test`
- `npm run lint`

### Latest validated outcome

- 2026-04-22: after delivering zen-first page navigation, normal-mode hybrid page controls, the first calm status/selection polish pass, a follow-up compact keyboard-affordance polish pass, and a normal-mode section/book progress-correlation fix, the frontend validation suite passed in full:
  - `npm run typecheck` ✅
  - `npm run test` ✅
  - `npm run lint` ✅
- Full Vitest result at that point: **33 passed test files / 116 passed tests**.

### Regression scenarios

- next/prev page updates page label and progress
- zen page navigation works via keyboard and pointer zones
- normal mode supports mixed page navigation plus manual scroll
- switching zen ↔ normal preserves effective reading position
- saved places, selection popup, and mark actions still behave correctly
- persisted resume after page navigation restores the expected place

### Manual smoke flow

1. Open a plain-text book in normal mode
2. Move 3–5 pages forward and backward with keyboard controls
3. Scroll manually and confirm page/progress reconciliation
4. Switch to zen mode and repeat page navigation
5. Change font scale in zen mode and verify reasonable remap
6. Save a marked place, reopen the book, and verify resume continuity

## Complexity Tracking

No constitution violations or complexity exceptions identified for this slice.
