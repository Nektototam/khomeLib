# Implementation Plan: Reader Redesign & Refactor

**Branch**: `[021-reader-redesign-refactor]` | **Date**: 2026-04-25 | **Spec**: [spec.md](spec.md)

## Summary

Refactor the reader after `020-reader-preferences-v1` lands. The goal is to make normal and zen mode share one coherent architecture, reduce regression risk, and redesign zen controls so they are compact and non-blocking. This is a structural/UX-hardening slice, not a new preferences feature.

## Technical Context

**Language/Version**: TypeScript 5.8.3, React 19, Next.js App Router 16.2, Node.js 22+  
**Primary Dependencies**: existing reader components/hooks, Vitest, Testing Library, existing personalization APIs  
**Storage**: No new storage; reuse `ReaderState.view_preferences.reader_preferences_v1` from 020  
**Testing**: Vitest unit/integration tests, manual browser smoke  
**Target Platform**: Desktop-first local browser reader; mobile must not regress  
**Project Type**: Frontend-heavy refactor in existing FastAPI + Next.js repo  
**Constraints**: Behavior-preserving first, no new API, calm/content-first UX, normal/zen parity, canonical locator safety

## Prerequisite

`020-reader-preferences-v1` should be merged or treated as the baseline before implementing this spec. If implementation starts on top of the same branch, keep commits logically separated so preferences v1 can still be reviewed/merged independently.

## Current Pain Points

- `reader-state.ts` mixes preferences, search, navigation, saved places, persistence hooks, resume scrolling, and formatting helpers.
- `reader-view-state.ts` orchestrates mode state, selection, search, preference persistence, page navigation, personal copy deletion, Lyceum routing, saved places and DOM effects.
- `reader-panels.tsx` mixes toolbar, search controls, preferences panel, reading surface, zen toolbar, sidebars, saved places, selection popover and personal copy panels.
- Zen mode still carries mode-specific text-scale naming and UX decisions that can diverge from normal mode.
- Preferences in zen can become noisy/blocking instead of calm and text-first.

## Target Structure

```text
frontend/components/reader/
├── reader-preferences.ts        # preference tokens, normalization, serialization, equality
├── reader-search.ts             # search session and DOM highlight helpers
├── reader-navigation.ts         # locator, progress, page metrics, saved places, resume target
├── reader-persistence.ts        # hydrate/persist/resume/active-section hooks
├── reader-mode-state.ts         # normal/zen switching, front matter, body overflow, scroll restore
├── reader-selection-state.ts    # selection capture/popover/copy state
├── reader-preference-state.ts   # immediate preference save and optimistic rollback
├── reader-view-state.ts         # orchestration over focused hooks
├── reader-toolbar.tsx           # normal + zen toolbars
├── reader-preferences-panel.tsx # compact reusable preferences chrome
├── reader-reading-surface.tsx   # article, footer, selection popover, page zones
├── reader-sidebar-panels.tsx    # navigation, saved places, Lyceum, personal copy
└── reader-panels.tsx            # temporary compatibility barrel only during migration
```

## Architecture Decisions

### Behavior-preserving extraction first

All extraction tasks should preserve current public component props and test behavior before any UX changes are made.

### Compatibility barrels during migration

`reader-state.ts` and `reader-panels.tsx` may temporarily re-export split modules to keep imports stable. They should be removed or reduced before completion.

### Zen chrome policy

Zen mode should expose controls through compact toolbar-triggered/collapsible UI. Preferences must not render as a permanent full panel that competes with the reading surface.

### Shared preference model

Normal and zen mode must use the same `ReaderPreferencesV1` state and the same update handlers. Any mode-specific presentation should be CSS/token mapping only.

## Validation Strategy

From `frontend/`:

- `npm run typecheck`
- `npm run lint`
- `npm run test`

Targeted during refactor:

- `npm run test -- content-item-reader.spec.ts personalization-flow.spec.ts reader-page-navigation.spec.ts`

Manual smoke:

1. Open a reader item in normal mode.
2. Navigate pages and verify bottom current-position footer.
3. Open search and saved places; preserve context.
4. Enter zen mode; verify no blocking preferences popup.
5. Use page zones/keyboard in zen.
6. Open compact controls/search/saved places in zen and close them.
7. Exit zen and verify current place/search/saved places remain coherent.
