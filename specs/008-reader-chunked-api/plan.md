# Implementation Plan: Reader Chunked API

**Branch**: `[008-reader-chunked-api]` | **Date**: 2026-04-02 | **Spec**: `D:\khomeLib\specs\008-reader-chunked-api\spec.md`  
**Input**: Feature specification from `/specs/008-reader-chunked-api/spec.md`

## Summary

Эволюционно перевести reader MVP с одного большого `content.text` payload на offset-based page delivery поверх уже сохранённых `text_chunks`: расширить существующий `/read` endpoint query params `chunk_offset` / `chunk_limit`, вернуть `chunks[]` + `total_chunks` + page-scoped `locator_seeds`, сохранить backward-compatible `content` fallback для материалов без чанков и обновить Next.js reader page на пагинацию и восстановление позиции.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.8, Node.js 22+  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Pydantic, Next.js App Router, React 19, Vitest  
**Storage**: PostgreSQL-backed persisted reader artifacts (`content_items`, `content_files`, `content_texts`, `text_chunks`); SQLite remains acceptable for automated tests  
**Testing**: `pytest`, backend API tests for reader contract, frontend Vitest integration smoke, manual browser smoke  
**Target Platform**: Local browser-based reader flow on Windows/Linux dev setups  
**Project Type**: Full-stack vertical slice (backend API contract + frontend UI)  
**Performance Goals**: Avoid shipping a full-book text blob in the common path; deliver a bounded page window (`chunk_limit` default 20, max 100) with predictable render cost  
**Constraints**: Local-first/offline-capable behavior, no new DB schema, preserve existing `/read` route and `content` fallback contract, keep complexity below progress-sync/chapter-navigation scope  
**Scale/Scope**: Single-user local library, large books with many chunks, chunked delivery for reader-capable items and backward-compatible fallback for legacy text-only items

## Constitution Check

- **I. Local-First and Privacy-First**: PASS — the slice works entirely on local persisted reader artifacts and local browser state.
- **II. Vertical Slices over Layer-Only Work**: PASS — the feature spans backend contract, persisted reader truth, frontend reader UI, and operator/test visibility.
- **III. Persisted Ingestion Truth**: PASS — chunk pages are built from persisted `text_chunks` and fallback from persisted `content_texts`, not from ad hoc parsing.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — the plan centers on explicit API contract changes, reader API tests, frontend type updates, and browser smoke validation.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — the slice keeps the existing route, avoids new subsystems, and leaves richer navigation/progress sync for later work.

## Project Structure

### Documentation (this feature)

```text
specs/008-reader-chunked-api/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── reader-api.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       └── content_items.py
│   ├── models/
│   │   ├── content_item.py
│   │   ├── content_text.py
│   │   └── text_chunk.py
│   ├── schemas/
│   │   └── reader.py
│   └── services/
│       ├── content_items.py
│       └── reader.py
└── tests/
    └── test_reader_api.py

frontend/
├── app/
│   └── items/
│       └── [id]/
│           └── read/
│               └── page.tsx
├── components/
│   └── reader/
│       └── reader-view.tsx
├── lib/
│   ├── api/
│   │   └── reader.ts
│   └── types/
│       └── reader.ts
└── tests/
    └── integration/
        └── content-item-reader.spec.ts
```

**Structure Decision**: keep the existing `content-items/{id}/read` route and dedicated `reader.py` service/schema modules from Reader MVP; evolve them with paginated DTOs and a two-path frontend reader (`chunks[]` first, `content` fallback second) rather than creating a parallel API surface.

## Phase 0 Research Output

- The repository already stores all pagination primitives in `text_chunks`; the feature is an API/UI evolution, not a storage redesign.
- The riskiest behavioral edge is accidentally triggering lazy `full_text` extraction in chunked mode; chunked delivery should prefer persisted chunks and avoid request-time reconstruction.
- Backward compatibility is best preserved by keeping `content` nullable and using it only when no chunks exist.
- Page-scoped `locator_seeds` are the smallest useful contract that keeps payload size bounded.
- Validation semantics are explicit: invalid query values fail with `422`, while past-the-end offsets return `200` with an empty page.

## Phase 1 Design Output

- `research.md` captures the endpoint-evolution choice, persisted-chunk design, validation semantics, and rollout order.
- `data-model.md` defines the new `ReaderChunkPageDto`, `ReaderDescriptorDto` additions, and chunked/fallback reader modes without any DB migration.
- `contracts/reader-api.md` formalizes request/response payloads for chunked, fallback, past-the-end, and validation-error scenarios.
- `quickstart.md` documents the backend/frontend validation path and manual smoke flow for the reader route.

## Implementation Notes

1. **Backend contract first**: add DTOs and query params before touching UI rendering.
2. **Service split by mode**: chunked path should page `text_chunks`; full-text fallback remains only for items without chunks.
3. **URL-first reader state**: `chunk_offset`/`chunk_limit` live in query params; localStorage only assists restoration.
4. **Tests before UI polish**: backend API tests should lock pagination semantics before frontend prev/next controls depend on them.

## Risks and Mitigations

- **Risk**: `build_reader_descriptor()` currently lazy-fills `full_text`, which could accidentally reintroduce heavy request-time work in chunked mode.  
  **Mitigation**: keep chunked assembly separate and prefer persisted chunks without on-demand extraction when chunk data exists.
- **Risk**: returning all `locator_seeds` would undermine payload reduction on large books.  
  **Mitigation**: explicitly filter seeds to the current page window and encode that rule in tests/contracts.
- **Risk**: frontend reader currently assumes `descriptor.content.text` exists when the reader is usable.  
  **Mitigation**: update types and component logic to support dual rendering paths (`chunks[]` vs `content`).
- **Risk**: offset edge cases become inconsistent across backend and frontend.  
  **Mitigation**: encode `422` and past-the-end `200` semantics directly in route validation and backend tests.

## Post-Design Constitution Check

- **I. Local-First and Privacy-First**: PASS — design remains fully local and browser-based.
- **II. Vertical Slices over Layer-Only Work**: PASS — backend changes are tied directly to a user-visible reader experience.
- **III. Persisted Ingestion Truth**: PASS — design continues to rely on `content_texts` / `text_chunks` as operational truth.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — design artifacts and rollout order remain centered on contract examples and automated coverage.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — no new subsystem is introduced; richer reader navigation can evolve later without breaking the route shape.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | — | — |
