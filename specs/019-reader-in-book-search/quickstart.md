# Quickstart: Reader In-Book Search

## Goal

Implement the full v1 in-book search slice for the browser reader without changing backend persistence contracts:

- explicit submit via button or Enter
- multi-result previous/next navigation without wrap-around
- direct jump from the compact results list
- normal/zen continuity for an active search session
- predictable `Скрыть поиск` vs `Очистить` behavior
- safe coexistence with saved places, selection popover, and canonical progress persistence

## Preconditions

- Feature context: `specs/019-reader-in-book-search/`
- Frontend workspace: `frontend/`
- Existing reader foundation already supports:
  - canonical locator persistence
  - normal/zen mode switching
  - page-first navigation
  - saved places
  - selection popover

## Primary files to touch

- `frontend/components/reader/reader-state.ts`
- `frontend/components/reader/reader-view-state.ts`
- `frontend/components/reader/reader-view.tsx`
- `frontend/components/reader/reader-panels.tsx`
- `frontend/app/globals.css`
- `frontend/tests/unit/reader-page-navigation.spec.ts`
- `frontend/tests/integration/personalization-flow.spec.ts`
- optionally `frontend/tests/integration/content-item-reader.spec.ts`

## Implementation sequence

1. Add failing tests for:
   - query normalization
   - match discovery in plain text
   - match discovery across inline markup within one block
   - next/previous navigation without wrap-around
   - query persistence across normal/zen mode switching
   - clearing/hiding search state without losing current reading position
2. Add search primitives in `reader-state.ts`:
   - query normalization helpers
   - searchable block extraction
   - result list/excerpt builders
   - active result navigation helpers
3. Extend `useReaderViewState()` in `reader-view-state.ts` with a shared `ReaderSearchSession` state machine.
4. Wire compact search UI into reader panels/views for both normal and zen mode.
5. Add calm highlight styling and active-result treatment.
6. Re-run tests and validate no regressions in continuity/saved places/selection.

## Validation

From `frontend/` run:

- `npm run typecheck`
- `npm run lint`
- `npm run test`

For a focused regression pass while iterating on the feature, run:

- `npm run test -- reader-page-navigation.spec.ts content-item-reader.spec.ts personalization-flow.spec.ts`

## Manual smoke checklist

1. Open a plain-text book and submit a query with several matches.
2. Verify auto-jump to the first match and active highlight appearance.
3. Navigate next/previous until `Начало списка` / `Конец списка` boundary feedback appears.
4. Jump directly to a later result from the compact results list.
5. Switch between normal and zen mode and confirm query, active result, and count survive.
6. Hide search UI with `Скрыть поиск` and confirm reopening via `Показать поиск` restores the same session.
7. Clear the query and confirm highlights/results disappear while the current reading location stays where the user navigated.
8. Save a marked place or open the selection popover while search is active and confirm adjacent reader flows still work.
9. Repeat on an HTML-backed book with inline markup in matched phrases.
