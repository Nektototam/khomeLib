# Data Model: Reader Preferences v1

## Overview

The slice extends the existing reader continuity substrate. No new persisted entity is required for v1; preferences live inside existing `ReaderState.view_preferences` and are normalized into one shared presentation model for normal and zen mode.

## Entities

### ReaderPreferencesV1

Canonical persisted payload for core reading comfort.

**Proposed location**:

- `view_preferences.reader_preferences_v1`

**Fields**:

- `theme: 'light' | 'sepia' | 'dark'`
- `fontFamily: 'serif' | 'sans'`
- `textScale: 'compact' | 'default' | 'relaxed'`
- `lineHeight: 'compact' | 'normal' | 'relaxed'`
- `contentWidth: 'narrow' | 'standard' | 'wide'`

**Validation rules**:

- All fields are optional at the raw payload boundary.
- Unsupported enum values are ignored field-by-field.
- Missing fields are filled from fallback sources/defaults during normalization.
- The payload must not overwrite unrelated `view_preferences` keys.

### EffectiveReaderPreferences

Normalized in-memory preference profile that the reader actually uses for rendering.

**Fields**:

- `theme`
- `fontFamily`
- `textScale`
- `lineHeight`
- `contentWidth`
- `source: 'book-state' | 'user-defaults' | 'defaults'`

**Validation rules**:

- Always fully populated.
- Always readable by construction.
- Always safe to apply without changing canonical locator semantics.

### ReaderPreferenceSeed

Derived fallback input for first-open / no-current-book-state scenarios.

**Fields**:

- `viewPreferences: Record<string, unknown>` — source payload from the latest relevant reader state
- `lastOpenedAt: string | null`
- `contentItemId: string | null`

**Notes**:

- This is not a new persisted store.
- It is derived from existing recent/continue-reading state or other existing personalization projections.

### SharedTextSizeModel

Intent-level token shared across normal and zen mode.

**Fields**:

- `token: 'compact' | 'default' | 'relaxed'`
- `normalModeTypography: derived runtime values`
- `zenModeTypography: derived runtime values`

**Validation rules**:

- One persisted token maps to both modes.
- Modes may render slightly different typography baselines, but the token meaning must remain coherent.

## Relationships

- One `ReaderState` contains one optional `ReaderPreferencesV1` payload inside `view_preferences`.
- One `EffectiveReaderPreferences` is derived from up to three sources:
  1. current book payload
  2. user-scoped seed
  3. static defaults
- `SharedTextSizeModel` is a subset of `EffectiveReaderPreferences`, not a separate persisted entity.

## Restore precedence

1. Current book `view_preferences.reader_preferences_v1`
2. Latest user-scoped preference seed derived from existing reader states
3. Hardcoded readable defaults

## Interaction with existing reader model

### Canonical reader locator

The current locator remains authoritative for:

- resume behavior
- progress persistence
- page-first navigation
- saved places
- search position reconciliation

Preferences never replace or redefine locator semantics; they only influence presentation.

### Existing view preferences

Existing keys such as `saved_places`, `catalog_return_href`, `reader_type`, and `source_format` remain valid and must survive preference saves unchanged.

### Legacy tolerance

If older payloads contain compatible flat keys (for example `theme`) or omit some new fields, normalization must preserve what is valid and default only what is missing/unsupported.
