# Reader Page-First UX — Implementation Outline

## Product target

## Companion documents

- `reader-best-practices-audit.md` — экспертная оценка reader-а по 20 критериям best practices.
- `reader-evolution-backlog.md` — execution-oriented backlog следующего reader этапа с MVP-границами, рисками и test focus.

Перевести browser reader к **page-first UX поверх continuous document model**:

- **zen mode** — page-first по умолчанию, calm/focus reading;
- **normal mode** — гибридный режим, где листание становится основным способом перемещения, но прокрутка остаётся доступной;
- **continuity** — по-прежнему опирается на canonical locator, а не на хрупкий viewport-only page number.

Итоговая цель: дать UX, близкий к современным e-reader паттернам, не ломая уже работающие resume / saved places / selection сценарии.

## Implementation status — 2026-04-22

### Delivered so far

- **US1 / zen-first MVP** delivered:
  - keyboard page navigation in zen mode;
  - left/right page zones;
  - zen progress chip tied to derived page metrics.
- **US2 / normal hybrid page-first** delivered:
  - explicit `Предыдущая страница` / `Следующая страница` controls in normal mode;
  - shared keyboard page navigation for normal and zen mode;
  - scroll reconciliation still updates effective page/progress in normal mode;
  - normal ↔ zen switching keeps the effective page position through canonical locator + derived metrics.
- **US3 / calm status and affordance polish** delivered:
  - normal mode now uses a single calm combined page/progress chip instead of duplicating page and percent in multiple places;
  - explicit page navigation clears active text selection/popover state before moving forward or backward;
  - normal and zen controls now expose the same compact `← → · PgUp / PgDn` affordance hint plus explicit keyboard shortcut metadata on page actions;
  - normal mode now derives a section-scoped primary page status when reading inside a chapter and keeps whole-book progress as secondary context, so chapter-focused reading no longer looks desynchronized from book-wide pagination;
  - compatibility coverage now includes page navigation alongside selection UI and saved-place behavior.

### Verified outcomes

- focused regression coverage passed for:
  - normal-mode page controls and scroll reconciliation;
  - normal ↔ zen page continuity;
  - zen keyboard/tap navigation;
  - section-scoped status correlation in normal mode alongside book-wide secondary context;
  - compact keyboard affordance rendering in normal and zen UI;
  - selection cleanup and compatibility during explicit page navigation.
- full frontend validation passed from `frontend/`:
  - `npm run typecheck`
  - `npm run test`
  - `npm run lint`
- current full Vitest result after the latest normal-mode correlation fix: **33 passed test files / 116 passed tests**.

## Why this direction fits the product

- `docs/design-direction-and-homepage.md` фиксирует reader как самый спокойный и сфокусированный режим продукта.
- Текущая реализация уже умеет:
  - считать `page/progress`;
  - сохранять точный locator;
  - восстанавливать paragraph-based position;
  - держать continuity между normal и zen mode.
- Значит, следующий разумный шаг — не новая persistence-модель, а переход от **scroll-first interaction** к **page-first navigation**.

## Existing substrate

### Reader state and continuity

- `frontend/components/reader/reader-state.ts`
  - page/progress calculation
  - precise locator helpers
  - paragraph annotation and lookup helpers
- `frontend/components/reader/reader-view-state.ts`
  - live reading position orchestration
  - hydration/persistence hooks
  - zen mode state
- `frontend/components/reader/reader-view.tsx`
  - reader shell and status panels
- `frontend/components/reader/reader-panels.tsx`
  - zen toolbar, saved places, navigation panels

### Already available continuity primitives

- `paragraph_index`
- `char_offset`
- `chunk_offset`
- `chunk_limit`
- current page / total pages / progress labels
- scroll continuity between normal and zen mode

## Core architectural decision

### Decision

Реализовать **page-navigation layer поверх текущего scroll container**, а не переводить reader на жёсткий paginated layout engine.

### Why

Это позволяет:

- сохранить устойчивость HTML/plain-text rendering;
- не ломать selection, saved places и section anchors;
- не переписывать continuity storage;
- избежать хрупкой screen-dependent pagination model.

### Explicit non-decision

Не строить на первом этапе:

- полноценный `CSS columns` / `fixed page frames` rendering engine;
- отдельную backend page model;
- page number как единственный persisted source of truth.

## UX model

### 1. Zen mode

Zen mode становится **page-first by default**.

#### Primary navigation

- `ArrowRight` / `Space` / `PageDown` → next page
- `ArrowLeft` / `Shift+Space` / `PageUp` → previous page
- click/tap right zone → next page
- click/tap left zone → previous page
- `Escape` → exit zen

#### UI behavior

- минимальный chrome;
- компактный progress label;
- optional auto-hide status line/tool chrome;
- scroll остаётся допустимым fallback, но не primary mental model.

### 2. Normal mode

Normal mode становится **hybrid page-first**.

#### Primary behavior

- page navigation доступна через keyboard и явные controls;
- scroll остаётся естественным fallback для exploratory reading;
- page/progress labels всегда отражают текущую effective position.

#### Product role

- zen = focused reading
- normal = flexible reading workspace

## Viewport page map model

### Runtime concept

Нужна derived runtime-структура:

- page start offset
- page end offset
- optional nearest paragraph index
- optional anchor / section context

### Inputs

- container height
- content padding
- font scale
- rendered paragraph/block geometry
- current reader mode

### Output

`ViewportPageMap[]`, пригодный для:

- `nextPage()`
- `prevPage()`
- resolving current visible page
- translating scroll position into page status

### Important rule

`ViewportPageMap` — derived runtime layer. Он **не заменяет** canonical persisted locator.

## Proposed execution phases

### Phase 0 — Research spike and instrumentation

#### Goals

- инвентаризировать текущий scroll-driven flow;
- определить, где лучше встраивать page boundary calculation;
- зафиксировать risks around HTML blocks, resize and selection.

#### Candidate files

- `frontend/components/reader/reader-state.ts`
- `frontend/components/reader/reader-view-state.ts`
- `frontend/tests/integration/personalization-flow.spec.ts`

#### Deliverables

- minimal debug helpers or temporary metrics during development;
- agreed boundary rules for plain text vs HTML paragraphs.

### Phase 1 — Shared page-navigation primitives

#### Goals

- ввести internal page navigation model;
- описать `next/prev page` actions;
- научить reader вычислять current viewport page.

#### Candidate changes

- add page map builder helpers in `reader-state.ts`
- add `goToNextPage`, `goToPreviousPage`, `resolveCurrentViewportPage`
- integrate them into `reader-view-state.ts`

#### Success checkpoint

- reader can move page-by-page programmatically inside the existing scroll container.

### Phase 2 — Keyboard and pointer affordances

#### Goals

- дать page-first controls без смены rendering engine.

#### Candidate changes

- extend global/local key handling in `reader-view-state.ts`
- add click/tap navigation zones in `ReaderReadingSurface`
- keep selection-safe behavior so text selection is not mistaken for page navigation

#### Success checkpoint

- keyboard and pointer navigation work reliably in both modes.

### Phase 3 — Zen mode page-first delivery

#### Goals

- сделать zen mode first-class page-reading experience.

#### Candidate changes

- zen-specific navigation profile
- compact zen status line/progress chip behavior
- optional hidden chrome that reappears on intent

#### Candidate files

- `frontend/components/reader/reader-view.tsx`
- `frontend/components/reader/reader-panels.tsx`
- `frontend/app/globals.css`

#### Success checkpoint

- zen mode no longer feels like plain scroll container with a toolbar.

### Phase 4 — Normal mode hybrid delivery

#### Goals

- внедрить page-first affordances, но сохранить research-friendly flexibility.

#### Candidate changes

- normal-mode prev/next controls
- sticky or compact status line
- mixed scroll + page update reconciliation

#### Success checkpoint

- reader supports both page stepping and free scroll without continuity drift.

#### Implementation note

- Delivered on 2026-04-22 through explicit normal-mode page controls, shared keyboard shortcuts, and scroll-driven reading-position reconciliation.

### Phase 5 — Continuity and mode-switch hardening

#### Goals

- убедиться, что page-first UX не ломает persisted locator semantics.

#### Candidate changes

- continue using precise locator merge logic
- ensure switching normal ↔ zen preserves effective reading position
- ensure resume works after reflow with best-effort viewport remap

#### Success checkpoint

- existing continuity regressions remain green.

### Phase 6 — Polish and follow-ups

#### Follow-up candidates

- `time left in chapter/book`
- bottom status line
- reader preference for navigation profile
- softer animations between pages
- touch gesture refinement

## Testing strategy

### Automated frontend tests

Add or extend:

- `frontend/tests/integration/personalization-flow.spec.ts`
- `frontend/tests/integration/content-item-reader.spec.ts`
- `frontend/tests/unit/use-track-html-active-section.spec.ts`
- new page-navigation-focused unit/integration tests if logic becomes large enough

### Test scenarios to cover

- next/prev page updates page and progress labels
- keyboard shortcuts navigate correctly
- zen mode page navigation works with `Escape` still intact
- normal mode mixed page+scroll usage stays consistent
- switching modes preserves effective position
- saved place creation still works after page navigation
- selection popover still behaves correctly
- persisted resume restores expected place after page-first navigation

### Validation commands

From `frontend/`:

- `npm run typecheck`
- `npm run test`
- `npm run lint`

## Risks and mitigations

### Risk: page map becomes brittle for rich HTML

**Mitigation**:
- use paragraph/block boundaries as primary anchors;
- degrade gracefully to nearest valid page boundary;
- do not require pixel-perfect immutable pagination.

### Risk: scroll and page navigation fight each other

**Mitigation**:
- treat page navigation as explicit action and scroll as passive signal;
- debounce page recomputation after scroll/resize;
- use one effective reading-position state machine.

### Risk: selection conflicts with tap/click navigation

**Mitigation**:
- suppress page navigation during active selection gesture;
- keep current selection snapshot logic as a guardrail.

### Risk: mode switching introduces page drift

**Mitigation**:
- persist canonical locator first;
- remap to viewport page second;
- never persist raw viewport page as the only truth.

### Risk: overbuilding into a custom rendering engine

**Mitigation**:
- keep phase boundaries strict;
- stop at page-navigation layer unless a later slice proves the need for real pagination.

## Candidate file map

### Most likely files to change first

- `frontend/components/reader/reader-state.ts`
- `frontend/components/reader/reader-view-state.ts`
- `frontend/components/reader/reader-view.tsx`
- `frontend/components/reader/reader-panels.tsx`
- `frontend/app/globals.css`
- `frontend/tests/integration/personalization-flow.spec.ts`
- `frontend/tests/integration/content-item-reader.spec.ts`

## Recommended implementation order

1. Freeze the page-first UX contract for zen vs normal mode.
2. Build shared page boundary helpers.
3. Add explicit next/prev page actions.
4. Wire keyboard shortcuts.
5. Deliver zen mode first.
6. Extend to normal mode hybrid behavior.
7. Harden continuity, saved places and selection regressions.
8. Polish status line and secondary affordances.

## Recommended non-goals for the first slice

- physical page-curl animation
- PDF-like fixed pagination
- backend schema changes for pages
- multi-device sync conflict resolution
- deeper analytics / reading statistics

## Manual smoke checklist

- открыть plain-text книгу
- проверить `next/prev page` в normal mode
- переключиться в zen mode и снова проверить page navigation
- проверить `Страница X из Y` и `%`
- прокрутить текст вручную после page navigation
- сохранить текущее место и reopened resume
- проверить selection + mark place
- переключить font scale in zen and убедиться, что position remap остаётся разумным
