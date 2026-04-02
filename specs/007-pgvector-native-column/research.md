# Research: pgvector Native VECTOR Column

**Feature**: 007-pgvector-native-column  
**Date**: 2026-04-02

---

## Decision 1: pgvector Python Package Version

**Decision**: Add `pgvector>=0.3` to `pyproject.toml` runtime dependencies.

**Rationale**:
- `pgvector` PyPI package provides `pgvector.sqlalchemy.Vector` type for SQLAlchemy.
- Version 0.3+ supports `mapped_column(Vector(N))` with proper SQLAlchemy 2 `Mapped[]` typing.
- No alternative SQLAlchemy pgvector integrations documented; `pgvector` is the canonical package.

**Alternatives considered**:
- Raw `Text` / `JSON` column with manual serialization — already in use; scales poorly.
- `sqlalchemy-pgvector` — unmaintained fork, not recommended.

---

## Decision 2: Handling Dynamic Dimensions

**Decision**: Fix dimension at migration time via `VECTOR(64)` DDL. Model uses `Vector(None)` to allow column reuse without hardcoding in Python code. Runtime dimension controlled by `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` (default: 64).

**Rationale**:
- pgvector requires dimension in DDL for HNSW/IVFFlat indexing.
- `Vector(None)` in SQLAlchemy skips dimension enforcement at ORM level — dimension mismatch is caught by PostgreSQL at INSERT time.
- If dimensions change, a new migration is required anyway (HNSW index re-build).

**Alternatives considered**:
- Compute dimension from settings at `upgrade()` time via `op.get_bind()` — makes migration non-repeatable.
- Store dimensions as 0 (`VECTOR` without number) — not valid pgvector DDL.

---

## Decision 3: SQLite Test Compatibility

**Decision**: Keep `embedding_json` column in tests by using a conditional SQLAlchemy type: `Vector(N)` on PostgreSQL, `JSON` on SQLite. Implement via `@compiles` or a runtime column switch in `conftest.py`.

**Chosen approach**: Add a `VECTOR_AVAILABLE` flag that detects pgvector import availability. In `ChunkEmbedding`, use `Vector(settings.semantic_embedding_dimensions)` when pgvector is importable, otherwise `JSON`. `conftest.py` SQLite engine already falls back transparently.

**Rationale**:
- All 54 existing tests run on SQLite in-memory — we cannot break them.
- `pgvector.sqlalchemy.Vector` silently falls back to text representation on SQLite (not supported), causing errors.
- Using a runtime branch on column type is the minimal pattern used across the pgvector community for SQLite CI.

**Alternatives considered**:
- Separate column name per dialect — breaks ORM layer; confusing schema.
- Skip semantic tests on SQLite — 6 tests currently pass in SQLite; we don't want to reduce coverage without reason.
- Use `@event.listens_for(engine, "connect")` to load SQLite extensions — not available for `pysqlite://`.

**Implementation**:
```python
# app/models/chunk_embedding.py
try:
    from pgvector.sqlalchemy import Vector as _Vector
    _PGVECTOR_AVAILABLE = True
except ImportError:
    _PGVECTOR_AVAILABLE = False

def _embedding_column_type(dimensions: int):
    if _PGVECTOR_AVAILABLE:
        return _Vector(dimensions)
    return JSON  # SQLite fallback
```
The `embedding_json` column is renamed to `embedding`. Tests that access `chunk_embedding.embedding_json` must be updated to `.embedding`.

---

## Decision 4: Migration Data Strategy

**Decision**: Inline `UPDATE chunk_embeddings SET embedding = embedding_json::text::vector` in Alembic `upgrade()` for live data migration. Zero-downtime for a personal library (≤ few thousand rows).

**Rationale**:
- Personal single-user server, not a large-scale deployment.
- `embedding_json` for `local-hash-v2` stores a 64-dim float list; cast `JSON → text → vector` works in pgvector.
- Preserves existing embeddings; no need to re-run expensive backfill.

**Alternatives considered**:
- Backfill after migration from scratch — wastes compute for existing local-hash embeddings.
- Leave old column in place and add new — confusing; two columns with same data.

---

## Decision 5: Semantic Search Query Path

**Decision**: Replace Python cosine loop with SQL `ORDER BY embedding <=> query_vector LIMIT k` (pgvector cosine distance operator).

**Rationale**:
- Eliminates full table scan + Python computation.
- `ChunkEmbedding.embedding.cosine_distance(query_vec)` from pgvector.sqlalchemy generates `embedding <=> :param` natively.
- Lexical bonus (`calculate_lexical_bonus`) is Python-only and cannot be pushed to SQL easily — kept as Python re-ranking step on the top-k candidates from SQL.

**Revised query pattern**:
```python
# Stage 1: SQL — top K*3 candidates by vector similarity
stmt = (
    select(ChunkEmbedding, TextChunk, ContentItem, ContentText.source_file_id)
    .join(TextChunk, TextChunk.id == ChunkEmbedding.chunk_id)
    .join(ContentItem, ContentItem.id == TextChunk.content_item_id)
    .join(ContentText, ContentText.id == TextChunk.content_text_id)
    .where(
        ContentItem.is_deleted.is_(False),
        TextChunk.embedding_status == "ready",
        ChunkEmbedding.model_name == query_embedding.model_name,
    )
    .order_by(ChunkEmbedding.embedding.cosine_distance(query_vec_pg))
    .limit(top_k * 3)
)

# Stage 2: Python — apply lexical bonus and deduplicate
```

**Alternatives considered**:
- Pure SQL lexical + vector ranking — requires pg FTS in same query; complex, not needed at personal scale.
- Hybrid with `ts_rank` join — premature optimization.

---

## Decision 6: SQLite Test Path for Semantic Search

**Decision**: On SQLite (tests), preserve the existing Python cosine loop using the `embedding` column as `JSON`. No separate code path needed — the `_PGVECTOR_AVAILABLE` flag controls the query branch.

**Query branching**:
```python
if _PGVECTOR_AVAILABLE and dialect == "postgresql":
    # SQL ORDER BY embedding <=> ...
else:
    # Load all rows, Python cosine loop (existing behavior)
```

**Rationale**: Test suite must remain green. The Python fallback is already tested and correct for SQLite.
