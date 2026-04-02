# Spec 007 — pgvector Native VECTOR Column

**Status:** Completed  
**Branch:** `007-pgvector-native-column`  
**Depends on:** Spec 006 (semantic layer MVP)

---

## Problem

`chunk_embeddings.embedding_json` stores float vectors as a JSON array.  
Cosine similarity is computed in Python after loading all embeddings from the DB — this does not scale.

Current bottleneck path:
```
SELECT * FROM chunk_embeddings -- loads all rows
→ Python: cosine_similarity(query_vec, row["embedding_json"])
→ Python: sort, slice top-k
```

With real Ollama embeddings (384–1024 dims), this is too slow even for a few thousand chunks.

---

## Goal

Replace `embedding_json JSON` with `embedding VECTOR(N)` using the pgvector extension.  
Similarity ranking becomes a SQL `ORDER BY embedding <=> query_vector LIMIT k` — executed in the database,  
with an optional HNSW or IVFFlat index for sub-linear retrieval.

---

## Scope

| In scope | Out of scope |
|---|---|
| Alembic migration: drop `embedding_json`, add `embedding VECTOR(64)` | Switching embedding model or dimensions |
| Update `ChunkEmbedding` SQLAlchemy model | IVFFlat tuning or HNSW parameter tuning |
| Update `semantic.py` to store/query using pgvector operators | Frontend changes |
| Keep SQLite on the Python cosine path for the test suite | Re-embedding existing data |
| Create initial HNSW cosine index in migration | |
| Update `embedding_worker.py` save path | |

---

## Model Change

### `backend/app/models/chunk_embedding.py`

```python
try:
    from pgvector.sqlalchemy import Vector as _PgVector
    _PGVECTOR_AVAILABLE = True
except ImportError:
    _PGVECTOR_AVAILABLE = False  # last-resort fallback when pgvector package is absent

# Replace:
embedding_json: Mapped[list[float]] = mapped_column(JSON, nullable=False, default=list)
# With:
embedding: Mapped[list[float]] = mapped_column(
    _PgVector(64) if _PGVECTOR_AVAILABLE else JSON, nullable=False
)
```

> Dimension `64` matches `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` default.  
> When the `pgvector` Python package is unavailable, the column type falls back to `JSON`.  
> The current revision is pinned to `64`, so `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` must stay `64` unless a follow-up migration updates both schema and model.

---

## Migration Plan

File: `alembic/versions/20260404_0007_add_pgvector_embedding_column.py`

```sql
-- upgrade
CREATE EXTENSION IF NOT EXISTS vector;
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM chunk_embeddings
        WHERE embedding_json IS NOT NULL
          AND embedding_json::jsonb = '[]'::jsonb
    ) THEN
        RAISE EXCEPTION 'chunk_embeddings contains empty embedding_json rows; delete them before applying revision 20260404_0007';
    END IF;
END
$$;
ALTER TABLE chunk_embeddings ADD COLUMN embedding text;
UPDATE chunk_embeddings
    SET embedding = embedding_json::text::vector
    WHERE embedding_json IS NOT NULL;
ALTER TABLE chunk_embeddings ALTER COLUMN embedding TYPE vector(64) USING embedding::vector(64);
ALTER TABLE chunk_embeddings ALTER COLUMN embedding SET NOT NULL;
ALTER TABLE chunk_embeddings DROP COLUMN embedding_json;
CREATE INDEX ix_chunk_embeddings_embedding_hnsw
    ON chunk_embeddings USING hnsw (embedding vector_cosine_ops);

-- downgrade
ALTER TABLE chunk_embeddings ADD COLUMN embedding_json json NOT NULL DEFAULT '[]'::json;
UPDATE chunk_embeddings SET embedding_json = (embedding::text)::json;
DROP INDEX IF EXISTS ix_chunk_embeddings_embedding_hnsw;
ALTER TABLE chunk_embeddings DROP COLUMN embedding;
```

> Dimension `64` matches `semantic_embedding_dimensions` default.  
> If changed, migration must be regenerated.

---

## Service Changes

### `backend/app/services/semantic.py`

**Store** (`save_embedding` or equivalent):
```python
chunk_embedding.embedding = artifact.vector  # list[float] → pgvector persists it
```

**Query** (replace Python cosine loop):
```python
query_vec = build_query_embedding(query_text)
# pgvector cosine distance: <=> operator (lower = more similar)
stmt = (
    select(ChunkEmbedding, (1 - ChunkEmbedding.embedding.cosine_distance(query_vec)).label("score"))
    .join(TextChunk)
    .join(ContentItem)
    .order_by(ChunkEmbedding.embedding.cosine_distance(query_vec))
    .limit(top_k)
)
```

---

## Compatibility

- Tests use SQLite for the default fast suite.  
    `semantic_search` detects the dialect at query time and falls back to the Python cosine loop when not on PostgreSQL.  
  All 54 existing tests continue to run and pass on SQLite with no mocking or skipping required.

- `KHOMELIB_VECTOR_BACKEND` now controls retrieval behavior on PostgreSQL: `pgvector` uses SQL `<=>`, `python` forces the legacy Python cosine loop, and legacy `json` is accepted as a backwards-compatible alias for `python`.

---

## User Stories

### US1 — VECTOR Column Storage (Priority P1 🎯 MVP)

**As an** operator,  
**I want** embedding vectors stored in a native `VECTOR(64)` pgvector column,  
**So that** the database can perform indexed similarity retrieval instead of loading all rows into Python.

**Acceptance criteria**:
- `ChunkEmbedding.embedding` is a `VECTOR(64)` column on PostgreSQL after `alembic upgrade head`.
- All write paths (`build_embeddings_for_chunks`, embedding worker) reference `.embedding`, not `.embedding_json`.
- All 54 existing tests pass on SQLite with no mocking or skipping.
- **Pre-migration**: rows where `embedding_json = '[]'` must be deleted — the migration intentionally aborts if such rows exist, to avoid inserting corrupt zero-dimension vectors.

### US2 — SQL Vector Similarity Query (Priority P2)

**As an** operator,  
**I want** semantic search to use `ORDER BY embedding <=> query_vector LIMIT k` in SQL,  
**So that** search latency scales with index lookups rather than a full table scan.

**Acceptance criteria**:
- On PostgreSQL: `EXPLAIN` on a semantic query shows `ORDER BY cosine_distance` against `chunk_embeddings`; no Python cosine loop executed.
- On SQLite (tests): Python cosine fallback continues to produce correct ranked results.
- Score values remain in `(0, 1]` range for normalized vectors; ranking is equivalent to the previous Python cosine loop.

---

## Acceptance Criteria

- [x] Alembic migration applies cleanly on pgvector/pgvector:pg17 Docker image.
- [x] `ChunkEmbedding.embedding` is a `VECTOR(64)` column after migration.
- [x] Rows with `embedding_json = '[]'` must be deleted before migration; migration aborts on non-empty zero-dim rows.
- [x] `semantic.py` uses SQL `<=>` operator for top-k retrieval on PostgreSQL (no Python cosine loop on PG path).
- [x] All existing 54 tests pass on SQLite (Python cosine fallback path unaffected).
- [x] `uv run pytest` green.
- [x] Smoke test: `alembic upgrade head` on a live PG, then `EXPLAIN SELECT ... ORDER BY embedding <=> '...'::vector LIMIT 5` confirms SQL-level ordering.

---

## Dependencies

- `pgvector` Python package (`pip install pgvector`) — add to `pyproject.toml`.
- PostgreSQL image `pgvector/pgvector:pg17` already in `infra/docker-compose.yml`.

---

## Tasks

See [`tasks.md`](tasks.md) for the full dependency-ordered task list.
