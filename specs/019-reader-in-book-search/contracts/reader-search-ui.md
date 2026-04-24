# Reader Search UI Contract

## Scope

This contract defines the first-slice reader-facing behavior for in-book search in the browser reader. No backend API contract is introduced in v1.

## Supported surfaces

- Normal reader mode
- Zen reader mode
- Plain-text content
- Rich-text HTML content

## User actions

### Search submission

The reader MUST execute search only when the user explicitly submits via:

- `Enter`
- search button/tap target

Typing alone MUST NOT trigger live search in v1.

### Result navigation

The reader MUST support:

- `previous match`
- `next match`
- direct jump from the compact result list

### Search dismissal

The reader MUST support two distinct actions:

- **Clear query** — remove submitted query, results, highlights, and search session state.
- **Hide search UI** — hide chrome/highlights while preserving the last submitted query, results, and active match for the current session.

## State contract

### Idle state

Shown when:

- no submitted query exists, or
- the current query is empty/whitespace-only

Must display:

- search input only
- no match count
- no highlights
- no boundary labels

### Results state

Shown when at least one result exists.

Must display:

- submitted query
- active position and total result count
- next/previous controls
- compact scrollable result list with contextual excerpts
- active match highlight on the reading surface

If a new submitted query yields results, the reader MUST automatically activate and navigate to the first result.

### No-results state

Shown when an explicit submitted query yields zero matches.

Must display:

- submitted query
- calm zero-results message
- no reader teleportation away from the current reading position
- no stale highlights from earlier queries

### Boundary state

When the active result is first or last in the ordered result set, the reader MUST present explicit boundary feedback.

The reader MUST NOT silently wrap from:

- last -> first
- first -> last

## Match semantics

### Plain text

Search is literal, case-insensitive, and whitespace-normalized over reader-visible text.

### Rich text

Search is literal, case-insensitive, and whitespace-normalized over reader-visible text inside a single paragraph/block.

The reader MUST support phrases that visually span inline markup within the same paragraph/block.

The reader is NOT required in v1 to match across different paragraphs or sections.

## Continuity contract

Search navigation MUST update the effective reader position through the existing canonical locator pipeline.

Search MUST NOT become a new persisted source of truth for:

- resume
- progress persistence
- saved places
- section/book progress model

## Compatibility contract

Active search MUST remain compatible with:

- normal/zen mode switching
- page-first navigation controls
- selection popover
- saved places

If conflicts occur, continuity and explicit user reading position remain the higher-order truth.

## Non-goals

This contract explicitly excludes:

- regex search
- fuzzy search
- morphology/lemmatization
- cross-book search
- advanced analytics/search workspace behavior
