# Reader Mode Contract

## Scope

Defines behavior that must stay stable while refactoring normal and zen reader modes.

## Shared model

- Normal and zen mode consume the same reader state orchestration.
- Normal and zen mode consume the same `ReaderPreferencesV1` payload and update handlers.
- Mode-specific differences are presentation/chrome decisions, not separate persisted state.

## Continuity safety

Mode switches and chrome interactions must preserve:

- current locator
- page navigation metrics
- active search query/current match
- saved places
- reader progress
- valid selection behavior; stale selection popover may close after reflow

## Zen UX

- Zen mode must be text-first.
- Preferences/search/saved places may be available through compact chrome.
- Preferences must not render as a permanent blocking popup or full panel that competes with reading.
- Escape exits zen mode unless focus is inside an interactive control that handles Escape itself.

## Migration rules

- Compatibility barrels are allowed during extraction.
- Public route behavior must remain stable.
- No new backend API or persistence entity is introduced by this refactor.
