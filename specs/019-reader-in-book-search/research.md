# Research: Reader In-Book Search

## Decision 1: Search state lives entirely in frontend reader session state

- **Decision**: Keep the first-slice search model as transient client-side state inside the existing reader orchestration layer.
- **Rationale**: The current reader already persists canonical progress via `ReaderState`, while search is explicitly session-scoped and must not become a new backend truth model. This keeps continuity canonical and avoids unnecessary API/database work.
- **Alternatives considered**:
  - Persist search state in backend `ReaderState` — rejected because the spec explicitly limits search to session-scoped state and the value does not justify a new persisted contract.
  - Store search state only in URL params — rejected because it creates noisy reader URLs and does not cleanly represent hidden-yet-restorable search chrome.

## Decision 2: Build search over normalized paragraph/block text, not over one giant document string

- **Decision**: Reuse reader paragraph/block segmentation as the searchable corpus and compute matches per paragraph/block.
- **Rationale**: `annotateReaderParagraphElements()` already provides stable paragraph indices and cumulative character offsets. Matching at this granularity aligns with existing locator/page logic and makes jump-to-result behavior explainable.
- **Alternatives considered**:
  - Search over a single concatenated document string — rejected because mapping matches back to DOM/context would be brittle, especially for rich HTML.
  - Introduce backend indexing — rejected because the slice is intentionally frontend-first and book-local.

## Decision 3: Rich-text matching should normalize inline markup within one paragraph/block only

- **Decision**: For HTML content, search against normalized reader-visible text within each searchable paragraph/block, allowing matches across inline markup boundaries inside that block.
- **Rationale**: This satisfies the clarified spec behavior while avoiding the complexity and ambiguity of cross-paragraph or cross-section matching.
- **Alternatives considered**:
  - Require exact DOM text-node alignment — rejected because user-visible phrases can span inline tags.
  - Support cross-block matching in v1 — rejected as higher complexity with low incremental value for the first slice.

## Decision 4: Search navigation must resolve back into canonical locator semantics

- **Decision**: Treat search as a transient navigation layer that updates effective reader position through existing paragraph/char/chunk metrics.
- **Rationale**: The current reader architecture already funnels page navigation, scroll reconciliation, resume, and saved places through canonical locator semantics. Search should join that path rather than create a competing location model.
- **Alternatives considered**:
  - Track search position only as result index — rejected because it would not integrate safely with continuity and page/progress labels.
  - Track DOM nodes directly — rejected because reflow/mode-switch invalidates raw node references.

## Decision 5: Normal and zen mode should share one search session model

- **Decision**: Keep a single `ReaderSearchSession` above presentation differences, with mode-specific chrome rendered in normal/zen surfaces.
- **Rationale**: The spec requires search continuity across mode switching. A shared orchestration model prevents split-brain behavior and duplicate logic.
- **Alternatives considered**:
  - Separate normal/zen search state — rejected because it risks divergence and violates the continuity expectation.

## Decision 6: Search chrome stays compact; results are a quiet jump list, not a workspace

- **Decision**: The first slice exposes a compact query input, count/status, next/previous actions, and a scrollable list of contextual matches.
- **Rationale**: This directly satisfies the spec while respecting the calm/content-first direction already established by the reader.
- **Alternatives considered**:
  - Full-width search panel/drawer with advanced controls — rejected as too heavy for the slice.
  - Count-only UI with no result list — rejected because the spec requires direct jump selection.

## Decision 7: Validation stays frontend-local and regression-oriented

- **Decision**: Validate with existing frontend commands plus targeted unit/integration coverage around reader search flows.
- **Rationale**: The feature introduces no backend contract in v1; the main risk is regression in continuity, normal/zen parity, selection popover behavior, and search targeting.
- **Alternatives considered**:
  - Backend/API test expansion — rejected because there is no new backend contract in the first slice.
