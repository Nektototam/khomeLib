# Quickstart: Reader Redesign & Refactor

## Goal

Stabilize and redesign the reader without mixing this work into `020-reader-preferences-v1`.

## Preconditions

- `020-reader-preferences-v1` is merged or used as a stable baseline.
- Existing reader tests pass before this refactor starts.

## Primary files

- `frontend/components/reader/reader-state.ts`
- `frontend/components/reader/reader-view-state.ts`
- `frontend/components/reader/reader-panels.tsx`
- `frontend/components/reader/reader-view.tsx`
- `frontend/app/globals.css`
- `frontend/tests/integration/content-item-reader.spec.ts`
- `frontend/tests/integration/personalization-flow.spec.ts`
- `frontend/tests/unit/reader-page-navigation.spec.ts`

## Implementation order

1. Add characterization tests for current normal/zen behavior.
2. Extract pure helper modules from `reader-state.ts`.
3. Extract persistence/mode/selection/preference hooks.
4. Split reader panels by responsibility.
5. Redesign zen controls as compact non-blocking chrome.
6. Remove compatibility barrels if imports are fully migrated.
7. Run targeted and full frontend validation.

## Validation

From `frontend/`:

- `npm run test -- content-item-reader.spec.ts personalization-flow.spec.ts reader-page-navigation.spec.ts`
- `npm run typecheck`
- `npm run lint`
- `npm run test`

## Manual smoke

1. Open a book in normal mode.
2. Verify current-position footer remains the canonical status surface.
3. Use search, saved places, page navigation and preferences trigger.
4. Enter zen mode and verify no always-visible blocking preferences panel.
5. Navigate with keyboard and page zones in zen.
6. Open/close compact zen controls without losing reading context.
7. Exit zen and verify locator/search/saved places remain coherent.
