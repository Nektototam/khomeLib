# Implementation Plan: Reader MVP

**Branch**: `[003-reader-mvp]` | **Date**: 2026-04-01 | **Spec**: `D:\khomeLib\specs\003-reader-mvp\spec.md`
**Input**: Feature specification from `/specs/003-reader-mvp/spec.md`

## Summary

Довести текущий catalog flow до настоящего чтения в браузере: добавить richer reader contract поверх уже существующего `GET /api/v1/content-items/{id}/read`, опереться на persisted `content_texts` / `text_chunks`, показать пользователю базовый readable view для `fb2` и `epub`, и отдать честный fallback/`pending` state там, где reader ещё не готов полностью.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.x, Node.js 22 LTS  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Next.js App Router, React 19  
**Storage**: PostgreSQL-backed persisted catalog artifacts (`content_items`, `content_files`, `content_texts`, `text_chunks`)  
**Testing**: pytest integration tests for reader contract + frontend smoke/integration test + manual browser smoke  
**Target Platform**: Local browser-based reading in dev environment on Windows/Linux  
**Project Type**: Full-stack vertical slice (backend contract + frontend UI)  
**Performance Goals**: Reader should open text-capable items quickly from persisted text without reparsing source files on every request  
**Constraints**: Keep MVP simple, no production-grade typography, no sync progress yet, no complex chapter model required  
**Scale/Scope**: Single-user local deployment, text-centric reading path for `fb2` / `epub` plus plain-text fallback

## Constitution Check

- **I. Local-First and Privacy-First**: PASS — reader works fully against local persisted artifacts and local storage roots.
- **II. Vertical Slices over Layer-Only Work**: PASS — feature connects backend contract, persisted data, and user-facing browser reading.
- **III. Persisted Ingestion Truth**: PASS — reader will use `content_texts` and `text_chunks` rather than reparsing files on every request.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — plan includes explicit reader contract tests and frontend smoke coverage.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — MVP reader remains simple but keeps room for chapters/locators/progress later.

## Project Structure

### Documentation (this feature)

```text
specs/003-reader-mvp/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       └── content_items.py
│   ├── schemas/
│   │   ├── content_items.py
│   │   └── reader.py
│   └── services/
│       ├── content_items.py
│       └── reader.py
└── tests/
    ├── test_content_items_api.py
    └── test_reader_api.py

frontend/
├── app/
│   └── items/
│       └── [id]/
│           ├── page.tsx
│           └── read/
│               └── page.tsx
├── components/
│   ├── catalog/
│   └── reader/
├── lib/
│   ├── api/
│   └── types/
└── tests/
    └── integration/
```

**Structure Decision**: backend keeps the route under `content-items/{id}/read`, but reader-specific assembly logic moves into a dedicated `reader.py` service and schema module. Frontend keeps catalog and reader connected through `items/[id]` -> `items/[id]/read` navigation.

## Phase 0 Research Output

- Current backend already has a primitive `/read` endpoint returning only `readerType`, `sourceFileId`, and empty `chapters`.
- Ingestion already persists `content_texts.full_text` and `text_chunks`, including text extraction for `fb2`, `epub`, and `txt`.
- The missing piece is not raw extraction but contract enrichment and browser UI.

## Phase 1 Design Output

- `research.md` records why the existing `/read` route should be evolved rather than replaced.
- `data-model.md` defines the reader descriptor, content payload, and locator seeds.
- `tasks.md` sequences the vertical slice from backend contract to frontend reader route.

## Implementation Notes

1. **Backend-first contract enrichment**: introduce explicit reader DTOs and move descriptor assembly into a dedicated service.
2. **Persisted text source selection**: choose a preferred `content_text` for the item and expose `text_chunks` as locator seeds.
3. **Frontend reader route**: add a simple browser page for readable content and wire a `Читать` entry point from the detail page.
4. **Fallback honesty**: if text is missing, show `pending`/`unavailable` instead of pretending the reader works.

## Risks and Mitigations

- **Risk**: Existing `/read` tests are too shallow and allow a misleading placeholder contract.  
  **Mitigation**: add dedicated backend tests for `ready`, `fallback`, and `pending` scenarios.
- **Risk**: Reader scope expands into chapter/navigation/annotation work.  
  **Mitigation**: keep `chapters`/locators MVP-light and defer rich navigation.
- **Risk**: Multiple files per content item complicate preferred source selection.  
  **Mitigation**: start with primary available file + matching `content_text`; document tie-break rules in service code.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Add dedicated `reader.py` service/schema layer | Reader assembly is now richer than generic content-item DTO shaping | Keeping everything in `content_items.py` would turn it into a kitchen-sink service and make future evolution messier |
