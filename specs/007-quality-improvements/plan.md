# Implementation Plan: Quality Improvements — Batch 1

**Branch**: `007-quality-improvements` | **Date**: 2026-04-02 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/007-quality-improvements/spec.md`

**Note**: This plan is a retroactive as-built record produced after implementation.
All changes are committed on branch `007-quality-improvements` (commit `e48f54d`).

## Summary

Six backend quality issues identified during MVP review were fixed directly on this branch:
DB-level pagination with SQL COUNT, PostgreSQL FTS with GIN index (+ SQLite fallback),
HTTP Basic Auth for admin endpoints (disabled by default), `ScanJob.started_at` semantics fix,
`debug=False` default, and documentation of `local-hash` as lexical (not semantic).
Two complex items were deferred to separate specs (`007-pgvector-native-column`, `008-reader-chunked-api`).
All 54 existing tests pass; `ruff check` is clean.

## Technical Context

**Language/Version**: Python 3.13
**Primary Dependencies**: FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3
**Storage**: PostgreSQL (pgvector/pgvector:pg17); SQLite for tests
**Testing**: pytest + SQLite in-memory via `conftest.py`; ruff for lint
**Target Platform**: Linux server (local NAS deployment)
**Project Type**: web-service (FastAPI backend)
**Performance Goals**: Catalog list response ≤ 100ms p95 for 10k items (pagination fix)
**Constraints**: Backwards-compatible auth (empty password = no auth)
**Scale/Scope**: Personal library, ~50k items

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|---|---|---|
| I. Local-First | ✅ PASS | No external services required. Auth is local env-var based. |
| II. Vertical Slices | ✅ PASS | Admin auth and pagination are operator-visible improvements. Each fix is independently testable. |
| III. Persisted Ingestion Truth | ✅ PASS | `started_at` fix improves reliability of persisted `scan_jobs` state. |
| IV. Contract-Driven, Test-Backed | ✅ PASS | All 54 tests pass. Contracts documented in `contracts/`. |
| V. Simplicity | ✅ PASS | No new abstractions. Each fix is the minimal correct change. |

**Post-design re-check**: No violations. GIN index and HTTP Basic Auth are additive; no contract breaking.

## Project Structure

### Documentation (this feature)

```text
specs/007-quality-improvements/
├── plan.md              # This file
├── spec.md              # Feature specification
├── research.md          # Technical decisions
├── data-model.md        # DB and settings changes
├── quickstart.md        # Validation commands
└── contracts/
    ├── admin-auth.md    # HTTP Basic Auth contract
    └── paginated-list.md # GET /content-items contract
```

### Source Code (affected files)

```text
backend/
├── alembic/versions/
│   └── 20260403_0006_add_fts_index_on_content_items.py  # GIN index migration
├── app/
│   ├── core/
│   │   ├── auth.py           # NEW: verify_admin_credentials dependency
│   │   └── config.py         # debug=False; admin_username/admin_password fields; local-hash comment
│   ├── api/routes/
│   │   ├── admin.py          # router dependencies=[Depends(verify_admin_credentials)]
│   │   └── content_items.py  # GET /content-items uses new (items, total) tuple
│   └── services/
│       ├── content_items.py  # list_content_items → (list, int); _build_text_search_clause()
│       ├── opds.py           # search_items → uses _build_text_search_clause()
│       ├── reader.py         # E501 lint fixes only
│       └── scan_worker.py    # started_at set before run_basic_scan

specs/
├── 007-pgvector-native-column/spec.md  # Deferred: VECTOR column migration
└── 008-reader-chunked-api/spec.md      # Deferred: reader pagination
```

**Structure Decision**: Option 2 (web application). Backend FastAPI service with pytest test suite.
Frontend not affected in this slice.

## Complexity Tracking

No constitution violations. All changes are minimal internal fixes or additive capabilities.

