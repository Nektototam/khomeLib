# Implementation Plan: Reader Preferences v1

**Branch**: `[020-reader-preferences-v1]` | **Date**: 2026-04-24 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/020-reader-preferences-v1/spec.md`

## Summary

Добавить следующий reader slice поверх уже влитых continuity / page-first / in-book-search foundations: **core reading comfort preferences** с calm/content-first UX, общей моделью размера текста для normal и zen mode и persisted user-scoped defaults без редизайна reader state model. Первая версия должна остаться evolutionary: preference payload хранится в существующем `ReaderState.view_preferences`, locator/continuity semantics остаются canonical source of truth, а пользователь получает компактные controls для `theme`, `font family`, `text size`, `line-height` и `content width`.

## Technical Context

**Language/Version**: TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+; Python 3.13 for minimal personalization-surface hardening where needed  
**Primary Dependencies**: existing reader hooks/components, Next.js App Router, FastAPI personalization endpoints, Vitest, Testing Library, pytest; no new persistence subsystem planned  
**Storage**: Existing PostgreSQL-backed `UserReaderState.view_preferences_json` substrate plus existing `PersonalContext`/recent reader-state data for first-open preference restoration; no new preferences table/entity in v1  
**Testing**: Vitest integration/unit coverage for reader flows, targeted pytest API coverage for personalization merge/restore semantics, manual browser smoke for normal/zen parity  
**Target Platform**: Desktop-first local browser reader in an authenticated local-library deployment; mobile/touch remains secondary but must not regress  
**Project Type**: Frontend-heavy vertical slice on top of an existing FastAPI + Next.js system  
**Performance Goals**: Preference changes should feel immediate on the current reading surface; restore on reopen/next book should add no noticeable friction and must not trigger cold-start resets  
**Constraints**: Local-first, calm/content-first UX, continuity/canonical locator safety, one shared text-size model across normal + zen, tolerant partial/legacy payload parsing, no settings cockpit/custom fonts/per-book presets/OS theme coupling  
**Scale/Scope**: One compact reader-level preference profile per authenticated user across the local library, implemented as an evolutionary extension of the current reader state/personalization substrate

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: Preferences remain fully local to the current deployment and reuse the existing authenticated personalization substrate; no cloud sync or external preference service is introduced.
- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: The slice is directly user-visible and improves daily reading comfort rather than adding invisible infrastructure only.
- **III. Persisted Ingestion Truth — ✅ PASS**: The plan reuses persisted `UserReaderState` view preferences and existing personal context instead of inventing a parallel truth model.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: Save/restore semantics, partial-payload tolerance, normal/zen coherence, and continuity-safe behavior are all explicitly testable.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The feature extends existing reader state, CSS, and personalization seams instead of creating a new settings subsystem or redesigning persistence.

**Post-design re-check**: No constitution violations identified. The slice remains bounded, user-facing, and evolutionary.

## Project Structure

### Documentation (this feature)

```text
specs/020-reader-preferences-v1/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── reader-preferences-contract.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       └── me.py
│   ├── schemas/
│   │   └── personalization.py
│   └── services/
│       └── personalization.py
└── tests/
    └── test_personalization_api.py

frontend/
├── app/
│   ├── globals.css
│   └── items/
│       └── [id]/read/
│           └── page.tsx
├── components/
│   └── reader/
│       ├── reader-panels.tsx
│       ├── reader-state.ts
│       ├── reader-view-state.ts
│       └── reader-view.tsx
├── lib/
│   ├── api/
│   │   └── personalization.ts
│   ├── server/
│   │   └── personalization.ts
│   └── types/
│       └── personalization.ts
└── tests/
    ├── integration/
    │   ├── content-item-reader.spec.ts
    │   └── personalization-flow.spec.ts
    └── unit/
        └── reader-page-navigation.spec.ts
```

**Structure Decision**: Slice остаётся frontend-first, но не frontend-only. Основная работа живёт в existing reader state/UI/CSS seams, а persistence опирается на уже существующие personalization contracts и при необходимости использует минимальную server-side aggregation из existing reader-state data для first-open defaults вместо нового user-settings subsystem.

## Phase 0 Research Output

- Current persisted substrate уже умеет хранить arbitrary `view_preferences`, делает shallow merge и сохраняет unrelated keys вроде `saved_places`; это делает feature явным evolutionary slice, а не поводом для новой сущности настроек.
- Current zen typography реализована как локальный `zenFontScale` state + CSS `data-zen-font-scale`, поэтому главный design task — обобщить её в shared text-size model для normal и zen mode, а не придумывать вторую independent state machine.
- Reader page уже server-rendered и аутентифицирован; при first-open без per-book reader state realistic fallback для user-scoped defaults можно получить через existing personalization server helpers / personal context, не ломая 404 semantics текущего `GET /me/content-items/{id}/reader-state`.
- Самые опасные пересечения — canonical locator continuity, page-first reflow после типографических изменений, active search/saved places, contrast across themes, и tolerant restore для partial/legacy payloads.
- Первый slice должен остаться жёстко ограниченным базовыми comfort controls: `theme`, `font family`, shared `text size`, `line-height`, `content width`.

## Phase 1 Design Output

- `research.md` фиксирует canonical payload location, restore precedence и причины, почему reuse current substrate лучше новой preferences-сущности.
- `data-model.md` описывает `ReaderPreferencesV1`, `EffectiveReaderPreferences`, `SharedTextSizeModel` и `ReaderPreferenceSeed` с инвариантами continuity safety и partial-payload tolerance.
- `contracts/reader-preferences-contract.md` документирует payload shape внутри `view_preferences`, restore precedence, legacy fallback behavior и нормализованный набор token values.
- `quickstart.md` описывает implementation order и ручной smoke flow: first open → change preferences → reload → open another book → switch normal/zen → verify search/saved places/continuity still hold.
- Если first-open restore окажется слишком хрупким без backend help, допустимо только минимальное evolutionary enhancement existing personalization projection, а не новый settings API/table.

## Architecture Decisions

### Preference persistence substrate

Persist canonical reader comfort payload inside existing `UserReaderState.view_preferences_json` under a dedicated namespaced key, e.g. `reader_preferences_v1`, while preserving existing top-level keys such as `saved_places`, `catalog_return_href`, `reader_type`, and `source_format`.

**Why**: this keeps preference semantics colocated with the existing reader-state substrate, works with the current shallow top-level merge behavior, and avoids cluttering unrelated view preference keys.

### Preference restore precedence

Restore effective preferences in the following order:

1. current book `view_preferences.reader_preferences_v1`
2. latest user-scoped preference payload derived from the user's existing reader states / personal context
3. readable defaults for any remaining missing fields

This allows the slice to behave as user-scoped defaults across books without adding a new persistence model.

### Why this is an evolutionary slice, not a state-model redesign

The implementation should extend `useHydrateReaderState`, `usePersistReaderProgress`, existing personalization DTOs, and current reader styling hooks rather than creating:

- a new global settings entity/table
- a separate reader-preferences API surface unless absolutely required
- separate normal-mode and zen-mode preference stores
- a multi-screen settings workspace

The existing reader foundation already has the right seams; the missing piece is normalized preference semantics and UI, not a new subsystem.

### Shared text-size model for normal and zen mode

Replace the isolated `zenFontScale` concept with one shared `textScale` token model (for example `compact` / `default` / `relaxed`) that lives in the common reader preference payload and is consumed by both modes.

Normal and zen mode should map the same token to mode-appropriate CSS custom properties rather than duplicate mode-specific values. The user intent is shared; the exact rendered typography may remain mode-sensitive as long as comfort feels equivalent and state does not diverge.

### Partial / legacy payload tolerance

Reader preference parsing must be field-by-field tolerant:

- prefer canonical `reader_preferences_v1`
- accept legacy flat keys where already present (for example `theme`)
- drop unsupported enum values per field
- fill only missing/invalid fields with safe defaults
- preserve all unrelated valid preference data

This keeps restore continuity-safe and avoids destructive normalization.

### UI scope stays intentionally small

The first slice ships only core reading comfort controls. It must not expand into per-book presets, custom font sourcing, OS theme sync, or a heavyweight settings cockpit. A compact shared control surface reused in normal and zen mode is the target.

## Implementation Notes

1. **Start with regression tests**: add failing coverage for same-book restore, cross-book user-scoped fallback, normal↔zen coherence, explicit preference persistence without location changes, and partial/legacy payload restoration.
2. **Introduce preference helpers in `reader-state.ts`**: centralize normalization, validation, payload serialization, effective-default resolution, and tolerance for partial/legacy shapes before wiring UI controls.
3. **Generalize shared reader preference state in `reader-view-state.ts`**: lift current zen-only font scale into a shared preference model that drives both normal and zen mode without split-brain state.
4. **Persist preference edits explicitly and immediately**: preference changes must auto-save on each control change even when `currentLocationSignature` does not change, so this slice likely needs a preference-specific save path or an extension of current reader-state persistence orchestration.
5. **Reuse one compact preferences UI in both modes**: `reader-panels.tsx` / `reader-view.tsx` should render different chrome density for normal and zen, but both surfaces must bind to the same underlying preference tokens.
6. **Drive presentation through CSS variables/tokens**: theme, font family, text scale, line-height, and content width should flow into `globals.css` through shared data attributes or CSS custom properties, with mode-specific derived styling only where needed.
7. **Keep continuity canonical**: preference edits must not overwrite `current_locator`, degrade saved progress, or reset search/saved-place context; selection popover may close when reflow invalidates its geometry, but layout reflow should otherwise reconcile through existing page/paragraph semantics.
8. **Use server-side fallback for first-open defaults when needed**: `frontend/app/items/[id]/read/page.tsx` can seed user-scoped defaults from existing personalization data so another book can inherit the last chosen environment without inventing a new store.
9. **Keep first slice bounded**: stop at core comfort controls and readable themes; do not fold in follow-up ambitions such as font uploads, presets, or extra chrome toggles.

## Risks and Mitigations

- **Risk**: shared text-size and width changes cause enough reflow to feel like lost progress.  
  **Mitigation**: keep canonical locator semantics untouched, recompute page/search-derived state from existing anchors/paragraph offsets, and cover preference-change regressions explicitly.

- **Risk**: user-scoped defaults work only for the current book and not across books.  
  **Mitigation**: define restore precedence up front and seed first-open defaults from existing recent reader-state/personal-context data.

- **Risk**: shallow merge semantics wipe nested preference fields or unrelated view-preference data.  
  **Mitigation**: always send a fully normalized `reader_preferences_v1` object on save, keep unrelated top-level keys intact, and add backend/frontend tests for partial updates.

- **Risk**: new themes or font combinations degrade contrast/readability.  
  **Mitigation**: keep the palette constrained to curated `light` / `sepia` / `dark` combinations and bounded typography tokens, and require readability by construction rather than warning/reset UX in v1.

- **Risk**: preferences UI grows into a noisy settings cockpit.  
  **Mitigation**: limit the first slice to one compact surface with five controls and no secondary settings taxonomy.

- **Risk**: search, selection popover, or saved places drift after typographic changes.  
  **Mitigation**: treat these as derived session states that must recompute from canonical reader markers rather than stale DOM assumptions.

## Validation Strategy

### Automated validation

Frontend, from `frontend/`:

- `npm run typecheck`
- `npm run lint`
- `npm run test`

Backend, if the slice touches personalization contracts/restore helpers, from `backend/`:

- `uv run pytest tests/test_personalization_api.py`

### Test-first delivery slices

1. **Backend/API regressions**
   - partial nested preference merge keeps unrelated `view_preferences`
   - current-book save/restore returns canonical payload
   - latest user-scoped preference fallback can seed another book without leaking across users
   - unsupported/legacy values degrade field-by-field to safe defaults

2. **Frontend integration regressions**
   - preferences apply immediately in normal mode
   - preferences apply immediately in zen mode
   - mode switching preserves equivalent presentation state
   - preference changes do not clear active search / saved places / current reading context
   - reopening the same book restores saved preferences
   - opening another book picks up user-scoped defaults when no per-book payload exists yet

3. **Frontend unit/regression coverage**
   - payload normalization/parsing helpers
   - shared text-scale mapping
   - field-by-field fallback for partial/legacy payloads
   - serialization preserves unrelated view-preference keys

### Manual smoke flow

1. Open a book with no saved reader state and verify readable defaults.
2. Change theme, font family, text size, line-height, and content width in normal mode.
3. Switch to zen mode and confirm the same preference intent survives without manual reconfiguration.
4. Reload the reader and confirm the same book restores the saved preference payload.
5. Open a different book and confirm user-scoped defaults seed the first-open experience.
6. Run in-book search, saved places, and page navigation after preference changes to confirm continuity-safe behavior.
7. Verify `light`, `sepia`, and `dark` themes keep main text and core controls readable.

## Expected Implementation Footprint

- `frontend/components/reader/reader-state.ts` — preference parsing/serialization helpers and effective-default resolution
- `frontend/components/reader/reader-view-state.ts` — shared preference state orchestration and explicit save flow
- `frontend/components/reader/reader-panels.tsx` — compact preference controls reused across normal and zen mode
- `frontend/components/reader/reader-view.tsx` — placement/wiring of the preference surface in both modes
- `frontend/app/globals.css` — theme/typography/width tokens and mode-aware presentation mapping
- `frontend/app/items/[id]/read/page.tsx` — optional server-side fallback seeding for first-open user-scoped defaults
- `frontend/lib/server/personalization.ts` / `frontend/lib/types/personalization.ts` — if reader route/server props need effective preference seed typing
- `backend/app/services/personalization.py` / `backend/tests/test_personalization_api.py` — only if minimal backend aggregation or merge hardening is required

## Complexity Tracking

No constitution violations or justified complexity exceptions identified. The plan deliberately reuses existing reader state, personal context, and CSS seams to avoid a preferences-subsystem rewrite.
<!-- EOF -->

