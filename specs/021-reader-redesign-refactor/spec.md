# Feature Specification: Reader Redesign & Refactor

**Feature Branch**: `[021-reader-redesign-refactor]`  
**Created**: 2026-04-25  
**Status**: Draft  
**Input**: User feedback: "reader ведет себя плохо; в zen режиме рассинхрон с normal, UX проблемы с popup/preferences; любое изменение влечет регрессии; лучше вынести redesign/refactor в отдельный spec после merge Reader Preferences v1."

## Scope

This feature is a follow-up redesign/refactor slice after `020-reader-preferences-v1` is merged. It does not add new preference values or persistence semantics. It stabilizes the reader architecture and UX so future reader changes are less regression-prone.

## User Scenarios & Testing

### User Story 1 - Получить предсказуемую читалку без регрессий (Priority: P1)

Как разработчик и пользователь reader-а, я хочу, чтобы normal и zen mode были покрыты characterization/regression tests до крупных перестановок, чтобы рефакторинг не ломал текущую позицию, поиск, пометки и навигацию.

**Why this priority**: Без страховочной сетки любой redesign превращается в лотерею.

**Independent Test**: Запустить targeted reader tests и увидеть, что они фиксируют текущие контракты normal/zen поведения, текущей позиции, search, saved places и page navigation.

**Acceptance Scenarios**:

1. **Given** reader открыт в normal mode, **When** пользователь использует page navigation, search, saved places и preferences trigger, **Then** текущий контекст чтения остаётся в ожидаемых canonical местах UI.
2. **Given** reader открыт в zen mode, **When** пользователь переключает страницы, search, saved places и выходит из режима, **Then** состояние не теряется и не появляется blocking preferences popup.
3. **Given** future refactor changes reader internals, **When** targeted tests are run, **Then** regressions in locator/search/saved places/mode switching are caught.

---

### User Story 2 - Разделить reader на устойчивые модули (Priority: P1)

Как разработчик, я хочу разнести reader domain helpers, persistence hooks, mode state, preference state, search state и UI panels по отдельным файлам, чтобы изменение одной области не ломало остальные.

**Why this priority**: Сейчас reader state and panels слишком связаны; именно это делает каждое изменение дорогим и рискованным.

**Independent Test**: После extraction public reader behavior stays green: typecheck, lint, targeted reader tests pass without changing route-level API.

**Acceptance Scenarios**:

1. **Given** reader helpers are split by responsibility, **When** preference state changes, **Then** search/navigation helpers do not require unrelated edits.
2. **Given** UI panels are split by chrome responsibility, **When** zen toolbar changes, **Then** normal sidebar/panels remain isolated.
3. **Given** compatibility barrels exist during migration, **When** imports migrate, **Then** barrels can be removed safely after validation.

---

### User Story 3 - Сделать zen UX спокойным и согласованным с normal mode (Priority: P2)

Как читатель, я хочу, чтобы zen mode был тексто-центричным и не ощущался отдельной читалкой с собственными настройками, popup-ами и сюрпризами.

**Why this priority**: Zen mode должен снижать шум, а не добавлять отдельную UX-вселенную.

**Independent Test**: Настроить reader in normal mode, перейти в zen, открыть/скрыть controls, выполнить search/page navigation/saved places, вернуться обратно и проверить сохранение контекста.

**Acceptance Scenarios**:

1. **Given** user enters zen mode, **When** preferences/search/saved places are needed, **Then** they are available through compact non-blocking chrome.
2. **Given** user changes reader presentation in either mode, **When** switching modes, **Then** normal and zen consume one shared model and do not diverge.
3. **Given** user exits zen mode, **When** normal mode is restored, **Then** current locator, search session, saved places and page position remain coherent.

## Requirements

- **FR-001**: The refactor MUST be behavior-preserving before any redesign behavior changes are introduced.
- **FR-002**: Reader tests MUST characterize normal and zen mode before extracting modules.
- **FR-003**: Reader domain helpers MUST be split by responsibility: preferences, search, navigation/locator, persistence.
- **FR-004**: Reader view state MUST be decomposed into focused hooks for mode, selection, preference persistence, and orchestration.
- **FR-005**: Reader UI panels MUST be split by chrome role instead of one monolithic `reader-panels.tsx`.
- **FR-006**: Normal and zen mode MUST consume the same reader preference state and handlers.
- **FR-007**: Zen mode MUST NOT show an always-visible or blocking preferences popup/panel.
- **FR-008**: Mode switching MUST preserve current locator, page-first navigation state, active search query/current match, saved places, and reader progress.
- **FR-009**: Refactor MUST NOT introduce a new preference persistence model or new settings API.
- **FR-010**: Compatibility barrels MAY be used during migration but MUST be removed or explicitly justified before completion.
- **FR-011**: Full frontend validation MUST pass before this slice is considered complete.

## Non-Goals

- New preference values beyond `020-reader-preferences-v1`.
- New backend persistence entities or APIs.
- Custom fonts, OS theme sync, per-book presets, or settings cockpit.
- Reader content extraction changes.

## Success Criteria

- **SC-001**: Targeted reader regression tests cover normal mode, zen mode, mode switching, search, saved places and page navigation.
- **SC-002**: `reader-state.ts`, `reader-view-state.ts`, and `reader-panels.tsx` are reduced to focused modules or compatibility barrels.
- **SC-003**: Zen preferences access is compact/non-blocking and no longer steals the reading surface.
- **SC-004**: `npm run typecheck`, `npm run lint`, and `npm run test` pass from `frontend/`.
- **SC-005**: Manual smoke confirms normal↔zen parity without locator/search/saved-place regressions.
