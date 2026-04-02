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

**Decision**: Fix dimension at `64` in both migration DDL and SQLAlchemy model. `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` stays operationally pinned to `64` for this revision.

**Rationale**:
- pgvector requires dimension in DDL for HNSW/IVFFlat indexing.
- Keeping the ORM type aligned with the schema avoids silent drift between Python and PostgreSQL expectations.
- If dimensions change, a new migration is required anyway (and the HNSW index must be rebuilt).

**Alternatives considered**:
- Compute dimension from settings at `upgrade()` time via `op.get_bind()` — makes migration non-repeatable.
- Store dimensions as 0 (`VECTOR` without number) — not valid pgvector DDL.

---

## Decision 3: SQLite Test Compatibility

**Decision**: Keep a single `embedding` attribute across dialects and rely on dialect-based query branching for SQLite tests.

**Chosen approach**: Add a `_PGVECTOR_AVAILABLE` import guard for environments that do not install the `pgvector` package at all. In the normal dev/test environment the package is installed, so ORM metadata still exposes `VECTOR(64)` even on SQLite; the semantic service stays safe because it branches on SQL dialect and never uses pgvector distance operators outside PostgreSQL.

**Rationale**:
- All 54 existing tests run on SQLite in-memory — we cannot break them.
- The critical compatibility point is the retrieval path, not the column label: SQLite must stay on Python cosine ranking.
- A small dedicated PostgreSQL smoke test can cover the live pgvector path without slowing down the fast SQLite suite.

**Alternatives considered**:
- Separate column name per dialect — breaks ORM layer; confusing schema.
- Skip semantic tests on SQLite — 6 tests currently pass in SQLite; we don't want to reduce coverage without reason.
- Use `@event.listens_for(engine, "connect")` to load SQLite extensions — not available for `pysqlite://`.

**Implementation**:
```python
# app/models/chunk_embedding.py
try:
    from pgvector.sqlalchemy import Vector as _PgVector
    _PGVECTOR_AVAILABLE = True
except ImportError:
    _PGVECTOR_AVAILABLE = False

embedding = mapped_column(_PgVector(64) if _PGVECTOR_AVAILABLE else JSON, nullable=False)
```
The `embedding_json` column is renamed to `embedding`. Query behavior, not column naming, is what differs between PostgreSQL and SQLite.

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

**Decision**: On SQLite (tests), preserve the existing Python cosine loop using the `embedding` attribute and branch purely on SQL dialect.

**Query branching**:
```python
if dialect == "postgresql":
    # SQL ORDER BY embedding <=> ...
else:
    # Load all rows, Python cosine loop (existing behavior)
```

**Rationale**: Test suite must remain green. The Python fallback is already tested and correct for SQLite.
