# Spec 007 — pgvector Native VECTOR Column

**Status:** Planned  
**Branch:** `007-quality-improvements`  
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
| Alembic migration: drop `embedding_json`, add `embedding VECTOR(N)` | Switching embedding model or dimensions |
| Update `ChunkEmbedding` SQLAlchemy model | HNSW/IVFFlat index (deferred to perf tuning) |
| Update `semantic.py` to store/query using pgvector operators | Frontend changes |
| Keep SQLite fallback (JSON column) for test suite | Re-embedding existing data |
| Update `embedding_worker.py` save path | |

---

## Model Change

### `backend/app/models/chunk_embedding.py`

```python
from pgvector.sqlalchemy import Vector
...
# Replace:
embedding_json: Mapped[list[float]] = mapped_column(JSON, nullable=False, default=list)
# With:
embedding: Mapped[list[float]] = mapped_column(Vector(None), nullable=False)  # dimension from settings
```

> `Vector(None)` → dimension set at migration time via `VECTOR(64)` DDL.  
> The dimension **must match** `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` (default: 64).

---

## Migration Plan

File: `alembic/versions/20260404_0007_add_pgvector_embedding_column.py`

```sql
-- upgrade
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE chunk_embeddings ADD COLUMN embedding vector(64);
UPDATE chunk_embeddings SET embedding = embedding_json::text::vector WHERE embedding_json IS NOT NULL;
ALTER TABLE chunk_embeddings ALTER COLUMN embedding SET NOT NULL;
ALTER TABLE chunk_embeddings DROP COLUMN embedding_json;

-- downgrade
ALTER TABLE chunk_embeddings ADD COLUMN embedding_json json NOT NULL DEFAULT '[]'::json;
UPDATE chunk_embeddings SET embedding_json = to_json(embedding);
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

- Tests use SQLite → pgvector is not available.  
  Keep `conftest.py` on SQLite; semantic tests that exercise DB similarity use a fake/mock or skip on non-PG.  
  Alternatively: run semantic integration tests against a real PG container in CI only.

- `KHOMELIB_VECTOR_BACKEND` env var (`pgvector` / `json`) can gate the code path.

---

## Acceptance Criteria

- [ ] Alembic migration applies cleanly on pgvector/pgvector:pg17 Docker image.
- [ ] `ChunkEmbedding.embedding` is a `VECTOR(64)` column after migration.
- [ ] `semantic.py` uses SQL `<=>` operator for top-k retrieval (no Python cosine loop).
- [ ] All existing tests pass (SQLite path unaffected).
- [ ] `uv run pytest` green.

---

## Dependencies

- `pgvector` Python package (`pip install pgvector`) — add to `pyproject.toml`.
- PostgreSQL image `pgvector/pgvector:pg17` already in `infra/docker-compose.yml`.

---

## Tasks

- [ ] Add `pgvector` to `pyproject.toml` dependencies.
- [ ] Write Alembic migration `20260404_0007_add_pgvector_embedding_column.py`.
- [ ] Update `ChunkEmbedding` model: rename column, use `Vector` type.
- [ ] Update `semantic.py` embedding save path.
- [ ] Update `semantic.py` similarity query to use `<=>` operator.
- [ ] Verify `embedding_worker.py` save call is compatible.
- [ ] Run `uv run pytest` — all tests green.
- [ ] Smoke test against live PG: backfill embeddings, run semantic search.
