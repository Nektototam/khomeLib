# Data Model: pgvector Native VECTOR Column

**Feature**: 007-pgvector-native-column  
**Date**: 2026-04-02

---

## Schema Change

### Table: `chunk_embeddings`

| Column | Before | After |
|---|---|---|
| `embedding_json` | `JSON NOT NULL DEFAULT '[]'` | *(dropped)* |
| `embedding` | *(does not exist)* | `VECTOR(64) NOT NULL` |

All other columns unchanged: `chunk_id`, `model_name`, `created_at`, `updated_at`.

**Dimension**: `64` — matches `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` default.  
Changing dimensions requires a new migration + re-backfill.

---

## Alembic Migration

**File**: `backend/alembic/versions/20260404_0007_add_pgvector_embedding_column.py`  
**Revision**: `20260404_0007`  
**Down revision**: `20260403_0006` (GIN index migration)

```sql
-- upgrade
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE chunk_embeddings ADD COLUMN embedding vector(64);
UPDATE chunk_embeddings
    SET embedding = embedding_json::text::vector
    WHERE embedding_json IS NOT NULL AND embedding_json != '[]'::json;
ALTER TABLE chunk_embeddings ALTER COLUMN embedding SET NOT NULL;
ALTER TABLE chunk_embeddings DROP COLUMN embedding_json;

-- downgrade
ALTER TABLE chunk_embeddings ADD COLUMN embedding_json json NOT NULL DEFAULT '[]'::json;
UPDATE chunk_embeddings SET embedding_json = to_json(embedding::text::json);
ALTER TABLE chunk_embeddings DROP COLUMN embedding;
```

> The `CREATE EXTENSION IF NOT EXISTS vector` is idempotent — safe to run on already-extended DBs.

---

## SQLAlchemy Model

**File**: `backend/app/models/chunk_embedding.py`

```python
try:
    from pgvector.sqlalchemy import Vector as _PgVector
    _PGVECTOR_AVAILABLE = True
except ImportError:
    _PGVECTOR_AVAILABLE = False

def _embedding_type():
    from app.core.config import get_settings
    if _PGVECTOR_AVAILABLE:
        return _PgVector(get_settings().semantic_embedding_dimensions)
    return JSON  # SQLite fallback in test suite
```

**Column rename**: `embedding_json` → `embedding`  
**Python type annotation**: `Mapped[list[float]]` (unchanged)

---

## Settings: No Changes

`KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` (default `64`) and `KHOMELIB_VECTOR_BACKEND` (default `"pgvector"`) already exist in `config.py`.

---

## Service Changes

### `backend/app/services/semantic.py`

| Location | Before | After |
|---|---|---|
| `build_embeddings_for_chunks` — save | `embedding_json=artifact.vector` | `embedding=artifact.vector` |
| `build_embeddings_for_chunks` — update | `existing.embedding_json = artifact.vector` | `existing.embedding = artifact.vector` |
| `semantic_search` — score | `cosine_similarity(query_vec, ce.embedding_json)` | SQL `ORDER BY embedding <=> query_vec` (PG) / Python cosine on `embedding` (SQLite) |

### `backend/app/models/__init__.py`
No changes if `ChunkEmbedding` already exported.

---

## Column Access After Migration

All code referencing `chunk_embedding.embedding_json` must change to `chunk_embedding.embedding`.  
This includes: `semantic.py` (search + save), `test_semantic_api.py` (if accessing column directly — verify).

---

## pgvector Package Dependency

**File**: `backend/pyproject.toml`

Add to `[project] dependencies`:
```
"pgvector>=0.3",
```
