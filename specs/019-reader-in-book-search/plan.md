# Implementation Plan: Reader In-Book Search

**Branch**: `[019-reader-in-book-search]` | **Date**: 2026-04-23 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/019-reader-in-book-search/spec.md`

## Summary

Добавить следующий reader slice поверх уже работающей continuity/page-first foundation: **поиск внутри текущей открытой книги** с calm/content-first UX, одинаково понятный в normal и zen mode. Первая версия остаётся session-scoped, book-scoped и client-driven: canonical reader locator продолжает быть источником истины, а search выступает как transient navigation layer поверх уже существующего reading state.

## Technical Context

**Language/Version**: TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+  
**Primary Dependencies**: existing reader hooks/components, DOM-based reader surfaces, Next.js App Router, Vitest, Testing Library; no new backend contract required for first slice  
**Storage**: Existing persisted `ReaderState` substrate remains unchanged; search state stays in client session memory and does not become backend-persisted user state in v1  
**Testing**: Vitest unit/integration coverage plus manual browser smoke for normal/zen search flows  
**Target Platform**: Desktop-first local browser reader; touch/mobile compatibility remains secondary but must not regress  
**Project Type**: Frontend-heavy reader interaction slice on top of an existing FastAPI + Next.js system  
**Performance Goals**: Query submit, match count, and next/previous navigation should feel immediate for typical local-library book sizes; mode switching and reflow recomputation must remain cheap enough for comfortable reading  
**Constraints**: Keep calm/content-first UX, preserve continuity and page-first model, support both `text/plain` and `text/html`, avoid backend rewrite, avoid turning search into a heavy results workspace  
**Scale/Scope**: One-book-in-memory search experience for long-form reading sessions with explicit non-goals around fuzzy/regex/morphology/cross-book search

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: Search stays inside the current local reading session and introduces no cloud or cross-device dependency.
- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: The work directly improves visible reader utility, not just internal plumbing.
- **III. Persisted Ingestion Truth — ✅ PASS**: The slice reuses already available reader-visible text and canonical locators instead of inventing a parallel persistence truth model.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: Search semantics, boundary behavior, mode switching, and continuity-safe navigation are all explicitly testable.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The first slice is intentionally incremental: transient in-memory search state over the current reader foundation, not a new indexing or pagination subsystem.

**Post-design re-check**: No constitution violations identified. The slice remains incremental, product-facing, and bounded.

## Project Structure

### Documentation (this feature)

```text
specs/019-reader-in-book-search/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── reader-search-ui.md
```

### Source Code (repository root)

```text
frontend/
├── app/
│   └── globals.css
├── components/
│   └── reader/
│       ├── reader-panels.tsx
│       ├── reader-selection.ts
│       ├── reader-state.ts
│       ├── reader-view-state.ts
│       └── reader-view.tsx
└── tests/
    ├── integration/
    │   ├── content-item-reader.spec.ts
    │   └── personalization-flow.spec.ts
    └── unit/
        └── reader-page-navigation.spec.ts
```

**Structure Decision**: Deliver the first slice primarily in frontend reader state/UI layers. The current backend/personalization substrate already persists canonical reading progress, so the main design work is transient search state, DOM-visible match mapping, and regression-safe navigation/highlighting.

## Phase 0 Research Output

- Current reader architecture is already centered around `reader-state.ts` primitives plus `reader-view-state.ts` orchestration; that is the right seam for search state and navigation.
- Canonical persisted progress already uses paragraph/char/chunk locators, so search navigation should resolve back into that same locator model rather than persisting independent search coordinates.
- Both plain-text and rich-text reader surfaces already depend on paragraph/block annotation (`annotateReaderParagraphElements()`), which can serve as the shared substrate for search indexing and match targeting.
- Existing risks are not raw matching logic but integration points: normal/zen mode parity, selection popover coexistence, saved places safety, reflow after resize/font changes, and calm UI density.
- Current regression coverage already exercises continuity, paging, mode switching, and selection behavior, so the search slice can extend a strong existing safety net instead of inventing a new one from scratch.

## Phase 1 Design Output

- Define a lightweight **Reader Search Session** model held in reader UI state with: normalized query, match results, active match index, boundary status, and UI open/closed state.
- Reuse annotated reader paragraphs/blocks as the searchable corpus for both supported surfaces, rather than introducing a backend index or new persisted search artifact for the first slice.
- Treat each **Match Result** as a mapping back to reader-visible context: paragraph identity, in-paragraph offset/range, and compact surrounding excerpt for quiet jump navigation.
- Keep canonical reader locator as the source of truth: moving to a search result updates effective reading position through existing paragraph/char/chunk semantics.
- Preserve mode parity by keeping search state above presentation differences: normal and zen render different chrome, but share one search session model.
- Explicitly model first/last result boundary state instead of wrap-around behavior.

## Architecture Decisions

### Search indexing model

Build a transient, in-memory searchable representation from currently rendered/available reader-visible text. The first slice should prefer deterministic paragraph/block segmentation over document-global string hacks, because the reader already reasons in paragraph and chunk terms.

### Match targeting model

Navigation targets should resolve to existing paragraph anchors plus precise char offsets where practical. Search is allowed to be best-effort in the rendered DOM, but it must always land the user in the correct local reading context and preserve continuity semantics.

### Highlighting model

Highlighting remains transient and local to the current query. It should clearly distinguish the active match from inactive matches without making the reading surface visually noisy.

### State ownership model

Search UI state lives with the reader session state on the client. Backend `ReaderState` remains responsible for reading continuity, not for long-lived search memory.

## Implementation Notes

1. **Start with failing tests**: add reproduction/expectation coverage for query normalization, match navigation, boundary behavior, and mode-switch persistence before implementing search logic.
2. **Add search primitives before UI**: extend `reader-state.ts` with normalization, searchable paragraph extraction, match discovery, excerpt building, and boundary-aware navigation helpers first.
3. **Centralize orchestration in `reader-view-state.ts`**: query updates, active match selection, highlight lifecycle, and locator reconciliation should flow through one reader state machine.
4. **Keep search chrome compact**: wire normal/zen controls in `reader-panels.tsx` and `reader-view.tsx` only after core state logic is stable; avoid introducing a large docked search panel.
5. **Protect existing interactions**: selection popover, saved places, chapter navigation, and zen mode toggles must continue to work when search is idle, active, updated, and cleared.
6. **Treat reflow as recomputation, not failure**: resize, typography changes, and mode switches should rebuild match targeting from the active query rather than trying to preserve stale DOM nodes.
7. **Do not persist search state to backend in v1**: if state survives mode switching and re-render inside the current session, that is sufficient for the first slice.

## Risks and Mitigations

- **Risk**: Rich-text matching becomes unstable when visible phrases are split across markup boundaries.  
  **Mitigation**: build search over normalized paragraph/block text and map results back to rendered segments conservatively; prefer correct context over overly clever DOM surgery.

- **Risk**: Search navigation conflicts with continuity and page-first progress semantics.  
  **Mitigation**: funnel every jump through the same canonical locator model already used for normal paging and resume behavior.

- **Risk**: Highlighting and selection UI compete visually or behaviorally.  
  **Mitigation**: keep selection popover and search highlight ownership explicit; clearing/updating search must remove stale highlight state cleanly.

- **Risk**: UI grows into a noisy result browser that damages reading comfort.  
  **Mitigation**: cap the first slice at compact query input, count/status, prev/next controls, and a quiet jump affordance with short context.

- **Risk**: Reflow causes active match drift or stale references after mode/font/viewport changes.  
  **Mitigation**: store active match semantically enough to recompute from the current query and paragraph map, not as raw DOM references.

- **Risk**: Feature scope expands toward fuzzy search, backend indexing, or cross-book search.  
  **Mitigation**: keep those explicitly out of scope and validate against the spec before extending behavior.

## Validation Strategy

### Automated validation

From `frontend/`:

- `npm run typecheck`
- `npm run test`
- `npm run lint`

### Test-first delivery slices

1. **Unit tests (red first)**
   - query normalization and empty-query handling
   - literal case-insensitive match discovery
   - boundary behavior without silent wrap-around
   - stale-match reset when query changes
   - paragraph/block-to-match targeting helpers

2. **Integration tests (red first)**
   - open search, find matches, navigate next/previous in normal mode
   - preserve query and active match across normal ↔ zen switching
   - clearing search removes highlight without corrupting current reading position
   - zero-results and boundary states remain calm and understandable
   - selection/saved places flows continue working with active search state

3. **Regression checks**
   - page/progress labels remain coherent after search jumps
   - persisted resume remains based on reading position, not search chrome state
   - existing page-first keyboard navigation still works when search is closed or not focused

### Manual smoke flow

1. Open a plain-text book and search for a repeated word
2. Navigate forward and backward across matches in normal mode
3. Switch to zen mode and confirm the same query/result context survives
4. Clear the query and verify current reading position remains where the user actually moved
5. Repeat on an HTML-backed book with chapter structure
6. Resize the viewport or change zen typography and verify match targeting is recomputed without broken state

## Expected Implementation Footprint

- `frontend/components/reader/reader-state.ts` — search helpers, normalization, match targeting primitives
- `frontend/components/reader/reader-view-state.ts` — search session orchestration and navigation integration
- `frontend/components/reader/reader-view.tsx` — top-level search chrome wiring for normal/zen layouts
- `frontend/components/reader/reader-panels.tsx` — compact search controls and result affordances
- `frontend/app/globals.css` — calm search/highlight styling
- `frontend/tests/unit/*` — low-level search helper coverage
- `frontend/tests/integration/*` — end-to-end reader search behavior and regressions

## Complexity Tracking

No constitution violations or justified complexity exceptions identified. The first slice deliberately stays short of backend indexing, fuzzy search, or a dedicated search workspace, which keeps the design evolutionary and aligned with the current reader architecture.
