# Implementation Plan: pgvector Native VECTOR Column

**Branch**: `007-pgvector-native-column` | **Date**: 2026-04-02 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/007-pgvector-native-column/spec.md`

## Summary

Replace `chunk_embeddings.embedding_json` (JSON array) with `embedding VECTOR(64)` using the pgvector extension. Similarity ranking moves from a Python full-table scan + cosine loop to an SQL `ORDER BY embedding <=> query_vector LIMIT k` operation. Addition of `pgvector>=0.3` Python package; Alembic migration inline-migrates existing data; test suite SQLite fallback preserved via dialect detection.

## Technical Context

**Language/Version**: Python 3.13  
**Primary Dependencies**: FastAPI 0.115, SQLAlchemy 2, Alembic, pydantic-settings 2, psycopg3, pgvector>=0.3 (NEW)  
**Storage**: PostgreSQL pgvector/pgvector:pg17 (production); SQLite in-memory (tests)  
**Testing**: pytest + SQLite in-memory; ruff lint  
**Target Platform**: Linux server (local NAS deployment)  
**Project Type**: web-service (FastAPI backend)  
**Performance Goals**: Semantic search response ≤ 200ms p95 for 10k chunks (from O(N) Python loop to SQL ORDER BY)  
**Constraints**: All 54 existing tests must pass on SQLite without change; backwards-compatible with local-hash-v2 embeddings via inline data migration  
**Scale/Scope**: Personal library, ~50k items, ~few thousand chunks in initial deployment

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|---|---|---|
| I. Local-First | ✅ PASS | pgvector is bundled in postgres docker image; no external service. |
| II. Vertical Slices | ✅ PASS | Semantic search is a user-visible feature; this improves it end-to-end. |
| III. Persisted Ingestion Truth | ✅ PASS | Inline migration preserves existing embeddings; no data loss. |
| IV. Contract-Driven, Test-Backed | ✅ PASS | API contract unchanged; SQLite fallback keeps 54 tests passing. |
| V. Simplicity | ✅ PASS | Column rename + dialect branch in service. No new abstractions. |

**Post-design re-check**: No violations. Dialect branch for SQLite fallback is minimal and conventional in pgvector projects.

## Project Structure

### Documentation (this feature)

```text
specs/007-pgvector-native-column/
├── plan.md                        # This file
├── spec.md                        # Feature specification
├── research.md                    # Phase 0: 6 decisions on pgvector integration
├── data-model.md                  # Phase 1: schema change + migration DDL
├── quickstart.md                  # Phase 1: validation commands
└── contracts/
    └── semantic-search.md         # POST /api/v1/search/semantic contract
```

### Source Code (affected files)

```text
backend/
├── pyproject.toml                 # Add pgvector>=0.3 dependency
├── alembic/versions/
│   └── 20260404_0007_add_pgvector_embedding_column.py  # VECTOR(64) migration
├── app/
│   ├── models/
│   │   └── chunk_embedding.py     # Rename column; use Vector type (PG) / JSON (SQLite)
│   └── services/
│       └── semantic.py            # Save path: .embedding; Query: SQL <=> (PG) / Python (SQLite)
└── tests/
    └── test_semantic_api.py       # Update column references if any direct access
```

**Structure Decision**: Option 2 (web application). Backend-only change; no frontend impact.

## Complexity Tracking

No constitution violations. Dialect-based column type branch is the minimal correct pattern for pgvector + SQLite co-existence.
