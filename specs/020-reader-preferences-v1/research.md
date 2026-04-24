# Research: Reader Preferences v1

## Decision 1: Reuse existing reader-state persistence instead of creating a new preferences entity

- **Decision**: Store the canonical preference payload inside existing `UserReaderState.view_preferences_json` rather than introducing a new user-settings table or dedicated preferences service.
- **Rationale**: The current personalization substrate already persists arbitrary `view_preferences`, merges top-level partial updates, and is user-scoped. This is enough to ship v1 without redesigning the state model.
- **Alternatives considered**:
  - New dedicated user-preferences table — rejected because the slice does not need a second persisted truth model.
  - Browser-only localStorage preferences — rejected because the spec requires user-scoped persistence that survives sessions and stays aligned with authenticated reader continuity.

## Decision 2: Namespaced payload inside `view_preferences`

- **Decision**: Persist a dedicated nested object such as `view_preferences.reader_preferences_v1` for the core comfort controls, while preserving existing top-level keys like `saved_places`.
- **Rationale**: A namespaced payload keeps the preference model coherent, reduces future collisions, and still fits the current shallow top-level merge behavior as long as the frontend sends the full normalized nested object on save.
- **Alternatives considered**:
  - Flat top-level keys only — rejected because they would further overload `view_preferences` and make future migrations murkier.
  - Separate parallel payload outside `view_preferences` — rejected as unnecessary contract growth.

## Decision 3: Use restore precedence instead of per-book-only behavior

- **Decision**: Resolve effective reader preferences by precedence: current book payload → latest user-scoped reader preference payload from existing reader states/personal context → safe defaults.
- **Rationale**: This keeps preferences user-scoped across books without inventing a new persistence surface, while still letting the current book remain authoritative when it already has a saved payload.
- **Alternatives considered**:
  - Per-book-only restore — rejected because it violates the “user-scoped defaults” requirement.
  - New `/me/reader-preferences` API backed by a new store — rejected for v1 as avoidable complexity.

## Decision 4: Shared text-size model replaces zen-only font scale

- **Decision**: Generalize current zen-only font scaling into one shared token model (`compact` / `default` / `relaxed`) used by both normal and zen mode.
- **Rationale**: The spec explicitly requires one shared text-size model and coherent normal↔zen behavior. Reusing the current zen token vocabulary makes this change evolutionary.
- **Alternatives considered**:
  - Keep separate normal and zen text-size values — rejected because it creates split-brain presentation state.
  - Use raw pixel values — rejected because intent-level tokens are easier to validate, persist, and map mode-safely.

## Decision 5: Presentation tokens should map through CSS variables, not per-mode ad hoc logic

- **Decision**: Drive theme, font family, text size, line-height, and content width through shared data attributes / CSS custom properties with mode-specific mappings only where the baseline layout differs.
- **Rationale**: The reader already has strong CSS seams, especially in zen mode. Token-driven styling is the cleanest way to keep UI and persistence aligned.
- **Alternatives considered**:
  - Inline style mutation in React only — rejected because it would fragment presentation logic and make theme review harder.
  - Separate full CSS systems for normal and zen — rejected because it undermines coherence.

## Decision 6: Preference changes need an explicit save path

- **Decision**: Treat preference edits as their own persistence trigger instead of relying only on location-signature-driven progress saves.
- **Rationale**: A user can change reading comfort without moving location at all; those changes still must persist immediately and survive reload/reopen.
- **Alternatives considered**:
  - Wait for the next location/progress change to save preferences — rejected because it risks silent data loss.
  - Save only on close/unmount — rejected because it is too fragile.

## Decision 7: Partial and legacy payloads must be parsed field-by-field

- **Decision**: Preference restore should accept partial/legacy payloads, preserve valid fields, and default only missing or unsupported values.
- **Rationale**: Existing tests and reader-state behavior already assume tolerant merge/restore semantics for `view_preferences`. The new slice should extend that expectation rather than break it.
- **Alternatives considered**:
  - Reject invalid payloads wholesale — rejected because it is hostile to incremental rollout and legacy data.
  - Force one-shot destructive migration — rejected because the slice is intentionally evolutionary.

## Decision 8: v1 stays limited to the core comfort set

- **Decision**: Ship only theme, font family, shared text size, line-height, and content width in the first slice.
- **Rationale**: This is the smallest set that meaningfully improves reading comfort while preserving calm/content-first UX.
- **Alternatives considered**:
  - Add per-book presets, OS theme sync, or custom fonts now — rejected as state-model and UX scope creep.
