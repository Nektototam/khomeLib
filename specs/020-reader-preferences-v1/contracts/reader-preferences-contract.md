# Reader Preferences v1 Contract

## Scope

This contract defines the first-slice persisted and reader-facing behavior for core reading comfort preferences.

## Canonical payload location

Reader preferences SHOULD be stored inside existing `view_preferences` under a dedicated nested key:

```json
{
  "saved_places": [],
  "catalog_return_href": "/catalog?...",
  "reader_preferences_v1": {
    "theme": "sepia",
    "font_family": "serif",
    "text_scale": "default",
    "line_height": "normal",
    "content_width": "standard"
  }
}
```

## Supported values

- `theme`: `light` | `sepia` | `dark`
- `font_family`: `serif` | `sans`
- `text_scale`: `compact` | `default` | `relaxed`
- `line_height`: `compact` | `normal` | `relaxed`
- `content_width`: `narrow` | `standard` | `wide`

## Restore precedence

The reader MUST resolve effective preferences in this order:

1. current book `view_preferences.reader_preferences_v1`
2. latest user-scoped reader preference payload derived from existing reader states
3. built-in readable defaults

## Implementation-aligned notes

- Latest user-scoped defaults are derived from the existing personalization context projection rather than a new settings store.
- Nested `reader_preferences_v1` updates are merged field-by-field, so partial saves preserve sibling preference fields and unrelated `view_preferences` keys such as `saved_places`.
- Normal and zen mode intentionally expose the same shared preference model through different chrome density; zen keeps the controls behind an explicit toggle instead of rendering a second independent settings surface.

## Persistence rules

- Preference changes MUST persist immediately on each control change, without a separate `Save` / `Apply` action in v1.
- Preference changes MUST persist even if reading position does not change.
- Preference saves MUST preserve unrelated `view_preferences` keys.
- Preference saves MUST NOT mutate `current_locator` semantics solely because presentation changed.

## Continuity safety

- Preference changes MUST NOT reset current place, saved progress, saved places, or active search context.
- Selection popover MAY close after typographic/layout reflow if its previous geometry is no longer trustworthy.
- Reflow after text/layout changes may alter runtime page mapping, but canonical locator semantics remain the source of truth.

## Readability guardrail

- All supported preference combinations MUST be curated and readable by construction.
- V1 MUST NOT rely on warning, reset-suggestion, or auto-correction UX to compensate for unsafe combinations.

## Partial / legacy tolerance

- If `reader_preferences_v1` is incomplete, restore MUST fill only the missing/invalid fields with defaults.
- If compatible legacy flat keys are present, restore MAY use them as fallback inputs.
- Unsupported values MUST be ignored per field rather than causing a full reset.

## Mode coherence

- Normal and zen mode MUST consume the same persisted preference model.
- `text_scale` MUST be shared across both modes.
- Modes MAY map shared tokens to mode-appropriate CSS values, but MUST NOT behave like independent preference universes.

## First-slice non-goals

This contract explicitly excludes:

- per-book preference presets as a distinct feature
- custom font uploads or remote font sourcing
- OS theme sync if it complicates the state model
- large multi-screen settings UI
