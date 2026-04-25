# Data Model: Reader Redesign & Refactor

## Overview

This slice does not introduce a new persisted entity or a new settings model. It reorganizes existing reader concerns into clearer boundaries while preserving the current continuity and personalization substrate established by earlier reader slices, especially `020-reader-preferences-v1`.

## Reused Concepts

### ReaderPreferencesV1

Existing persisted comfort model reused as the shared preference payload for both normal and zen mode.

**Purpose**:

- keep one coherent reading-comfort model across modes;
- avoid mode-specific preference drift;
- avoid introducing a new persistence contract.

**Key invariants**:

- one shared preference model drives both normal and zen mode;
- unsupported or legacy payload values continue to normalize safely;
- preference persistence must not overwrite unrelated reader view-preference data.

### ReaderModeState

User-visible mode and chrome state that governs how the reader moves between normal and zen behavior.

**Includes**:

- current mode (`normal` or `zen`);
- mode-entry and mode-exit continuity behavior;
- front-matter visibility and other mode-specific chrome decisions;
- body overflow / scroll-restoration behavior tied to mode switching.

**Key invariants**:

- switching modes never creates a second independent preference universe;
- exiting zen restores the same canonical reading context rather than a fresh session.

### ReaderSearchSession

Current in-book search state that must remain continuity-safe through refactor.

**Includes**:

- active query;
- current match;
- search visibility/chrome state;
- DOM highlighting lifecycle.

**Key invariants**:

- mode changes preserve query and current-match continuity;
- refactor boundaries must not reset search state unless the current user flow already allows it.

### ReaderNavigationState

Canonical reading-position and page-first context that the reader must preserve while responsibilities are split.

**Includes**:

- current locator;
- page metrics and current page context;
- saved places;
- resume target / progress state.

**Key invariants**:

- locator remains the source of truth for continuity;
- page-first navigation remains continuity-safe through reflow and mode switching;
- saved places survive refactor and preference-driven reflow.

### ReaderChromeSurface

Visible reader UI surfaces that expose actions without redefining the underlying state model.

**Includes**:

- toolbar;
- preferences access;
- reading surface;
- sidebar/supporting panels;
- zen compact controls.

**Key invariants**:

- chrome is reorganized by responsibility, not by creating separate feature silos;
- zen controls remain compact and non-blocking;
- the reading surface remains primary, especially in zen mode.

## Proposed Module Boundaries

The refactor introduces module boundaries around the reused concepts above.

### Pure/domain boundaries

- `reader-preferences` — preference normalization and equality helpers
- `reader-search` — search-session and highlight behavior
- `reader-navigation` — locator, progress, page metrics, resume/saved-place helpers
- `reader-persistence` — hydration/persistence/resume/active-section hooks

### Orchestration boundaries

- `reader-mode-state` — normal/zen switching and related continuity behavior
- `reader-selection-state` — selection capture and popover lifecycle
- `reader-preference-state` — optimistic preference save and rollback behavior
- `reader-view-state` — composition layer over focused hooks

### UI boundaries

- `reader-toolbar`
- `reader-preferences-panel`
- `reader-reading-surface`
- `reader-sidebar-panels`

## Relationships

- `ReaderPreferencesV1` influences presentation only; it does not replace `ReaderNavigationState` as the continuity source of truth.
- `ReaderModeState` and `ReaderChromeSurface` shape how controls are exposed, but both operate over the same underlying preference, search, and navigation state.
- `ReaderSearchSession` and `ReaderNavigationState` must remain stable during mode switching and during typography/layout reflow.
- Temporary compatibility seams may bridge old and new module boundaries during migration, but they are not a new domain concept.

## Migration Notes

- This file documents **reused reader concepts**, not a new storage schema.
- No new backend entities, tables, or settings APIs are introduced by this slice.
- If compatibility barrels remain at the end, they must be justified as transitional architecture rather than silent permanent coupling.
