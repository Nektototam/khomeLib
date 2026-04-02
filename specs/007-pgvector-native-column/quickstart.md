# Quickstart: pgvector Native VECTOR Column

**Feature**: 007-pgvector-native-column

---

## Prerequisites

- Docker running with `infra/docker-compose.yml` (uses `pgvector/pgvector:pg17`)
- `uv` installed

---

## 1. Install pgvector Python package

```bash
cd backend
uv add pgvector
```

---

## 2. Run migrations (local PG)

```bash
cd backend
uv run alembic upgrade head
```

Migration `20260404_0007` runs:
1. `CREATE EXTENSION IF NOT EXISTS vector`
2. Aborts early if `chunk_embeddings.embedding_json` still contains empty `[]` payloads
3. Adds `embedding`, migrates existing data inline, converts it to `VECTOR(64)`
4. Creates the initial HNSW cosine index

---

## 3. Run tests (SQLite, fast)

```bash
cd backend
uv run pytest tests/ -q
# Expected: 54 passed (SQLite fallback active)
```

---

## 4. Verify column type on live PG

```bash
psql -c "\d chunk_embeddings"
# Should show:
#  embedding | vector(64) | not null
# (no embedding_json column)
```

---

## 5. Smoke test: embed + query

Start services:
```bash
docker compose -f infra/docker-compose.yml up -d
cd backend
uv run uvicorn app.main:app --reload
```

Backfill embeddings (if any exist):
```bash
curl -s -u admin:secret -X POST http://localhost:8000/api/v1/admin/embeddings/backfill \
  -H "Content-Type: application/json" \
  -d '{"limit": 100}' | python -m json.tool
```

Semantic search (verify SQL ORDER BY path):
```bash
curl -s -X POST http://localhost:8000/api/v1/search/semantic \
  -H "Content-Type: application/json" \
  -d '{"query": "фантастика приключения", "limit": 5}' | python -m json.tool
```

---

## 6. Verify pgvector query plan

```bash
psql -c "EXPLAIN SELECT chunk_id FROM chunk_embeddings ORDER BY embedding <=> '[0.1,0.2,...]'::vector LIMIT 5;"
# Expected: ORDER BY embedding <=> ... on chunk_embeddings
# Typical plan on migrated DB: "Index Scan using ix_chunk_embeddings_embedding_hnsw"
```

---

## 7. Optional automated PostgreSQL smoke test

```bash
cd backend
KHOMELIB_RUN_PG_SMOKE_TESTS=1 uv run pytest tests/test_pgvector_integration.py -q
```

Optional override for a dedicated smoke database:

```bash
cd backend
KHOMELIB_RUN_PG_SMOKE_TESTS=1 KHOMELIB_PG_TEST_DATABASE_URL=postgresql+psycopg://khomelib:change-me@localhost:5432/khomelib uv run pytest tests/test_pgvector_integration.py -q
```

---

## 8. Lint check

```bash
cd backend
uv run ruff check app/
# Expected: All checks passed!
```

---

## Rollback

To revert the migration:
```bash
cd backend
uv run alembic downgrade 20260403_0006
```

The downgrade re-adds `embedding_json JSON`, reconstructs values from the vector column, and drops the HNSW index.
