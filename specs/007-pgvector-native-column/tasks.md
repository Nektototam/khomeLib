# Tasks: pgvector Native VECTOR Column

**Input**: Design documents from `/specs/007-pgvector-native-column/`
**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Tests**: Not explicitly requested in spec — omitted per task generation rules. Existing 54 tests serve as regression gate (regressions validated in Polish phase).

**Organization**: 2 user stories — US1 (storage layer: VECTOR column + save path) and US2 (query layer: SQL `<=>` operator).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (US1, US2)
- File paths are relative to repo root

---

## Phase 1: Setup

**Purpose**: Add pgvector Python package so all downstream tasks can import `pgvector.sqlalchemy`.

- [ ] T001 Add `pgvector>=0.3` to `[project] dependencies` in `backend/pyproject.toml` and run `uv sync` to lock

**Checkpoint**: `from pgvector.sqlalchemy import Vector` imports successfully in the venv.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Migration DDL and model type must both be complete before any service code can reference the new column.

**⚠️ CRITICAL**: T004–T006 cannot start until T002 **and** T003 are both complete.

- [ ] T002 [P] Create Alembic migration `backend/alembic/versions/20260404_0007_add_pgvector_embedding_column.py` — revision `20260404_0007`, down_revision `20260403_0006`; upgrade: `CREATE EXTENSION IF NOT EXISTS vector`, `ADD COLUMN embedding vector(64)`, inline data migration `SET embedding = embedding_json::text::vector WHERE embedding_json IS NOT NULL AND embedding_json != '[]'::json`, `ALTER COLUMN embedding SET NOT NULL`, `DROP COLUMN embedding_json`; downgrade: re-add `embedding_json json`, copy back, drop `embedding`
- [ ] T003 [P] Update `backend/app/models/chunk_embedding.py` — add try/except import of `pgvector.sqlalchemy.Vector`; add `_PGVECTOR_AVAILABLE` flag; replace `embedding_json: Mapped[list[float]] = mapped_column(JSON, ...)` with `embedding: Mapped[list[float]] = mapped_column(Vector(64) if _PGVECTOR_AVAILABLE else JSON, nullable=False)`; remove unused `JSON` import when pgvector is available (keep for fallback branch)

**Checkpoint**: `uv run python -c "from app.models.chunk_embedding import ChunkEmbedding; print(ChunkEmbedding.__table__.c.keys())"` lists `embedding`, not `embedding_json`.

---

## Phase 3: User Story 1 — VECTOR Column Storage (Priority: P1) 🎯 MVP

**Goal**: chunk_embeddings persists vectors in the native `VECTOR(64)` column; all write paths reference `.embedding`; embedding worker chain is compatible.

**Independent Test**: Run `uv run pytest tests/test_semantic_api.py -q` on SQLite — all semantic tests pass with Python cosine fallback on the renamed `.embedding` column.

- [ ] T004 [US1] Update `build_embeddings_for_chunks` in `backend/app/services/semantic.py` — change `embedding_json=artifact.vector` → `embedding=artifact.vector` in the `ChunkEmbedding(...)` constructor call; change `existing.embedding_json = artifact.vector` → `existing.embedding = artifact.vector` in the update branch
- [ ] T005 [P] [US1] Audit `backend/app/services/embedding_worker.py` for any direct references to `embedding_json` — rename to `.embedding` if found; verify it delegates to `semantic.build_embeddings_for_chunks` and requires no further changes

**Checkpoint**: `uv run pytest tests/test_semantic_api.py -q` — all tests green on SQLite.

---

## Phase 4: User Story 2 — SQL Vector Similarity Query (Priority: P2)

**Goal**: `semantic_search` uses `ORDER BY embedding <=> query_vec LIMIT top_k*3` on PostgreSQL; falls back to Python cosine loop on SQLite (test environment); `cosine_similarity` helper retained for SQLite fallback path; lexical bonus re-ranking continues to apply.

**Independent Test**: Existing `test_semantic_search_returns_ranked_result` passes; on a live PG instance `EXPLAIN` shows `ORDER BY cosine_distance`.

- [ ] T006 [US2] Update `semantic_search` in `backend/app/services/semantic.py` — add dialect detection using `inspect(db.get_bind()).dialect.name == "postgresql"` (requires `from sqlalchemy import inspect`); when PG: build `query_vec` as list, execute SQL `ORDER BY ChunkEmbedding.embedding.cosine_distance(query_vec).limit(payload.limit * 3)`, then apply `calculate_lexical_bonus` re-ranking in Python; when SQLite: keep existing Python cosine loop but read `.embedding` instead of `.embedding_json`; replace `cosine_similarity(query_embedding.vector, chunk_embedding.embedding_json)` → `cosine_similarity(query_embedding.vector, chunk_embedding.embedding)`; update `score` calculation for PG path: `(1 - cosine_distance_value) + lexical_bonus`; remove unused imports after changes (verify before removing)

**Checkpoint**: `uv run pytest tests/ -q` — all 54 tests green.

---

## Final Phase: Polish & Cross-Cutting Concerns

- [ ] T007 Run `uv run pytest tests/ -q` from `backend/` and confirm all 54 tests pass with no regressions
- [ ] T008 [P] Run `uv run ruff check app/` from `backend/` and fix any lint violations introduced by model/service changes
- [ ] T009 [P] Smoke test on live PG: run `uv run alembic upgrade head`, verify `\d chunk_embeddings` shows `embedding | vector(64)` (no `embedding_json`), then run `psql -c "EXPLAIN SELECT chunk_id FROM chunk_embeddings ORDER BY embedding <=> '[0.1,...]'::vector LIMIT 5"` and confirm SQL-level ordering

---

## Dependency Graph

```
T001 (pyproject.toml)
  ├── T002 [P] (migration DDL)
  └── T003 [P] (model type)
        ├── T004 [US1] (save path)
        └── T005 [P] [US1] (worker audit)
              └── T006 [US2] (query path)
                    ├── T007 (test suite)
                    └── T008 [P] (lint)
```

**Story completion order**: US1 must complete before US2 (service query uses the renamed column).

---

## Parallel Execution Examples

**After T001 completes:**
- T002 (migration) and T003 (model) can run in parallel — different files, no dependency on each other.

**Within US1 (after T003 + T004):**
- T005 (worker audit) is a read/fix task with no write overlap with T004 — can run in parallel with T004's review step.

---

## Implementation Strategy

**MVP Scope (Phase 1 + Phase 2 + Phase 3 = US1 complete)**:
Delivers a working VECTOR(64) column with correct save path. Existing semantic search still works via Python cosine on the renamed column. Tests pass. can stop here and defer US2 (query optimization) to a later session.

**Full Scope (all phases)**: Also replaces the Python cosine loop with SQL `<=>` operator, achieving the O(log N) retrieval goal.

**Key risk**: The inline data migration cast `embedding_json::text::vector` must handle edge cases (empty arrays `'[]'`). The `WHERE embedding_json != '[]'::json` guard in the migration DDL ensures rows with empty embeddings get `NULL` and are caught by the `SET NOT NULL` constraint — intentionally failing fast rather than inserting a zero vector silently.
