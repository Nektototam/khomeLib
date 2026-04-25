# Quickstart: Reader Preferences v1

## Goal

Implement the first reader-comfort preferences slice without redesigning the reader state model:

- compact in-reader preferences surface
- themes: `light`, `sepia`, `dark`
- font family: `serif`, `sans`
- shared text-size model for normal + zen
- bounded line-height and content-width controls
- persisted user-scoped defaults with tolerant restore
- no regressions in continuity, page-first navigation, search, or saved places

## Preconditions

- Feature context: `specs/020-reader-preferences-v1/`
- Existing reader foundations already landed:
  - `013-reader-continuity`
  - `018-reader-page-first-ux`
  - `019-reader-in-book-search`
- Current reader route is server-rendered and authenticated.

## Primary files to touch

- `frontend/components/reader/reader-state.ts`
- `frontend/components/reader/reader-preferences.ts`
- `frontend/components/reader/reader-preference-actions.ts`
- `frontend/components/reader/reader-view-state.ts`
- `frontend/components/reader/reader-view-adapters.ts`
- `frontend/components/reader/reader-standard-layout.tsx`
- `frontend/components/reader/reader-zen-layout.tsx`
- `frontend/components/reader/reader-panels.tsx`
- `frontend/components/reader/reader-scroll.ts`
- `frontend/app/globals.css`
- `frontend/app/items/[id]/read/page.tsx`
- `frontend/lib/types/personalization.ts`
- `frontend/lib/server/personalization.ts`
- `backend/app/services/personalization.py` (if minimal fallback/merge hardening is needed)
- `backend/tests/test_personalization_api.py`
- `frontend/tests/integration/content-item-reader.spec.ts`
- `frontend/tests/integration/personalization-flow.spec.ts`
- `frontend/tests/unit/reader-page-navigation.spec.ts`
- `frontend/tests/unit/reader-view-adapters.spec.ts`
- `frontend/tests/unit/reader-scroll.spec.ts`
- `frontend/tests/unit/use-track-html-active-section.spec.ts`

## Implementation sequence

1. Add failing tests for:
   - preference normalization / fallback from partial and legacy payloads
   - immediate preference application in normal mode
   - immediate preference application in zen mode
   - shared text-size persistence across normal ↔ zen
   - reload restore for the same book
   - first-open fallback on another book using user-scoped defaults
2. Add reader preference parsing / serialization helpers in `reader-preferences.ts`, re-exported through `reader-state.ts`.
3. Replace zen-only local typography behavior with a shared preference model in `reader-view-state.ts` and extracted preference action helpers.
4. Keep `ReaderView` thin by routing state through `reader-view-adapters.ts`, `reader-standard-layout.tsx`, and `reader-zen-layout.tsx`.
5. Reuse one compact preferences surface in `reader-panels.tsx`, with zen exposing it behind an explicit toggle instead of a separate preference universe.
6. Drive rendering through shared data attributes and CSS tokens in `globals.css`.
7. Persist preference changes immediately on every control change and seed first-open defaults from existing personalization context when the current book has no saved payload.
8. Re-run targeted reader regressions plus typecheck/lint and verify continuity/search/saved-place regressions stay green.

## Validation

From `frontend/` run:

- `npm run test -- content-item-reader.spec.ts personalization-flow.spec.ts reader-page-navigation.spec.ts reader-view-adapters.spec.ts reader-scroll.spec.ts use-track-html-active-section.spec.ts`
- `npm run typecheck`
- `npm run lint`

From `backend/` run:

- `uv run pytest tests/test_personalization_api.py`

## Manual smoke checklist

1. Open a book with no saved reader preferences and verify readable defaults.
2. Open preferences and change all five controls in normal mode.
3. Confirm the reading surface updates immediately and current place does not reset.
4. Switch to zen mode and verify the same comfort settings remain logically equivalent.
5. Reload the page and confirm the same book restores the previous preference set.
6. Open another book with no per-book state and verify it inherits the latest user-scoped defaults.
7. Run a small in-book search and use saved places after preference changes to confirm adjacent reader flows still work.
8. Review `light`, `sepia`, and `dark` themes for text/control readability.
