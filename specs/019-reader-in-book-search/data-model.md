# Data Model: Reader In-Book Search

## Overview

The first slice introduces transient frontend-only entities layered on top of the existing reader continuity substrate. No new backend persistence is required.

## Entities

### ReaderSearchSession

Represents the current in-book search state for one open book in one active reader session.

**Fields**:

- `query: string` — raw user input currently visible in the UI.
- `submittedQuery: string | null` — last query actually executed via explicit submit.
- `normalizedQuery: string | null` — whitespace-normalized, case-folded form used for matching.
- `status: 'idle' | 'results' | 'no-results'` — high-level search state.
- `isOpen: boolean` — whether search chrome is currently visible.
- `activeMatchId: string | null` — current active match.
- `activeMatchIndex: number` — zero-based index of the active match within the result set.
- `totalMatches: number` — total number of matches for the submitted query.
- `boundary: 'none' | 'start' | 'end'` — navigation boundary indicator.
- `results: MatchResult[]` — ordered result set for the current book.

**Validation rules**:

- Empty or whitespace-only queries resolve to `idle` state.
- `submittedQuery` and `normalizedQuery` are `null` when `status === 'idle'`.
- `activeMatchId` must reference an item in `results` when `status === 'results'`.
- `activeMatchIndex` must be `0 <= index < totalMatches` when `status === 'results'`.

**State transitions**:

- `idle -> results`
- `idle -> no-results`
- `results -> results` (new submit or navigation)
- `results -> idle` (clear query)
- `results -> results` with `isOpen=false` (hide search UI)
- `no-results -> results | idle`

### SearchableBlock

Represents one searchable paragraph/block derived from the rendered reader surface.

**Fields**:

- `blockId: string` — stable local identifier for the current render.
- `paragraphIndex: number | null` — reader paragraph index when available.
- `anchorId: string | null` — current chapter/anchor context if resolvable.
- `charOffsetStart: number` — cumulative normalized character offset for the block start.
- `charOffsetEnd: number` — cumulative normalized character offset for the block end.
- `normalizedText: string` — reader-visible normalized text used for matching.
- `previewText: string` — compact human-readable text excerpt.

**Validation rules**:

- `charOffsetEnd >= charOffsetStart`
- `normalizedText` must be non-empty
- Search corpus excludes empty blocks

### MatchResult

Represents a single found occurrence of the submitted query.

**Fields**:

- `id: string` — stable per-query result identifier.
- `blockId: string` — owning searchable block.
- `paragraphIndex: number | null`
- `anchorId: string | null`
- `matchStart: number` — start offset inside normalized block text.
- `matchEnd: number` — end offset inside normalized block text.
- `absoluteCharOffset: number` — best-effort absolute offset for locator reconciliation.
- `excerptBefore: string`
- `excerptMatch: string`
- `excerptAfter: string`
- `isActive: boolean` — derived presentation flag.

**Validation rules**:

- `matchEnd > matchStart`
- `absoluteCharOffset >= 0`
- `excerptMatch` must be non-empty

### SearchPresentationState

Derived UI-only representation for compact reader chrome.

**Fields**:

- `countLabel: string | null` — e.g. `3 из 12`.
- `statusLabel: string | null` — e.g. `Совпадений нет`, `Начало списка`, `Конец списка`.
- `canGoPrevious: boolean`
- `canGoNext: boolean`
- `showResultsList: boolean`
- `showHighlights: boolean`

## Relationships

- One `ReaderSearchSession` contains many `MatchResult` items.
- Each `MatchResult` belongs to exactly one `SearchableBlock`.
- `MatchResult.absoluteCharOffset` maps back into the existing canonical reader locator flow.
- `SearchPresentationState` is derived from `ReaderSearchSession`, not persisted separately.

## Interaction with existing reader model

### Canonical Reader Locator

The existing canonical reader locator remains authoritative for:

- progress persistence
- page/progress calculations
- mode-switch remapping
- saved places and resume behavior

Search never replaces it; search only chooses the next effective locator target.

### Saved Places and Selection

Search does not create saved places automatically. Selection and saved-place actions remain separate user intents and must continue to function while a search session is active.
