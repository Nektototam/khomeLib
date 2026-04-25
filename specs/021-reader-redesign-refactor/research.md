# Research: Reader Redesign & Refactor

## Decision 1: Split after Reader Preferences v1 merge

- **Decision**: Keep `020-reader-preferences-v1` focused on shipped preference behavior and move reader redesign/refactor into `021-reader-redesign-refactor`.
- **Rationale**: Mixing preference persistence with a broad reader architecture redesign makes review and regression analysis too hard.
- **Alternative rejected**: Continue expanding `020` tasks — rejected because it creates a dry-fruit compote of feature and refactor scopes.

## Decision 2: Characterization tests before extraction

- **Decision**: Add tests around current normal/zen behavior before moving code.
- **Rationale**: The reader is regression-prone; tests define the behavior contract while code is split.
- **Alternative rejected**: Extract first and test after — rejected because it hides behavior drift.

## Decision 3: Extract pure helpers before hooks and UI

- **Decision**: Split `reader-state.ts` pure helper domains first, then hooks, then UI panels.
- **Rationale**: Pure helper extraction is lower risk and creates stable imports for hook/UI refactors.

## Decision 4: Zen UX should be non-blocking

- **Decision**: Zen controls should be compact, toolbar-triggered or collapsible, and should not show an always-visible preferences panel.
- **Rationale**: Zen mode is supposed to reduce chrome and support text-first reading.

## Decision 5: No new persistence model

- **Decision**: Reuse `ReaderPreferencesV1` and existing personalization APIs from 020.
- **Rationale**: This spec addresses architecture/UX coherence, not persistence capability.
