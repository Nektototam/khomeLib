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
- `frontend/components/reader/reader-view-state.ts`
- `frontend/components/reader/reader-panels.tsx`
- `frontend/components/reader/reader-view.tsx`
- `frontend/app/globals.css`
- `frontend/app/items/[id]/read/page.tsx`
- `frontend/lib/types/personalization.ts`
- `frontend/lib/server/personalization.ts`
- `backend/app/services/personalization.py` (if minimal fallback/merge hardening is needed)
- `backend/tests/test_personalization_api.py`
- `frontend/tests/integration/content-item-reader.spec.ts`
- `frontend/tests/integration/personalization-flow.spec.ts`
- `frontend/tests/unit/reader-page-navigation.spec.ts`

## Implementation sequence

1. Add failing tests for:
   - preference normalization / fallback from partial and legacy payloads
   - immediate preference application in normal mode
   - immediate preference application in zen mode
   - shared text-size persistence across normal ↔ zen
   - reload restore for the same book
   - first-open fallback on another book using user-scoped defaults
2. Add reader preference parsing / serialization helpers in `reader-state.ts`.
3. Replace zen-only font-size state with shared preference state in `reader-view-state.ts`.
4. Add compact shared controls in `reader-panels.tsx` / `reader-view.tsx`.
5. Drive rendering through CSS tokens/data attributes in `globals.css`.
6. Wire explicit preference persistence so changes save even without location movement.
7. If required, seed first-open defaults through existing server personalization data in the reader route.
8. Re-run tests and verify continuity/search/saved-place regressions stay green.

## Validation

From `frontend/` run:

- `npm run typecheck`
- `npm run lint`
- `npm run test`

From `backend/`, if personalization backend code changes:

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
