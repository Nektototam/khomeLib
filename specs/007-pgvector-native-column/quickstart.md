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
2. Renames `embedding_json → embedding` as `VECTOR(64)`
3. Migrates existing data inline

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
# With HNSW index: shows "Index Scan using ... on chunk_embeddings"
# Without index: shows "Seq Scan" — acceptable before indexing step
```

---

## 7. Lint check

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

The downgrade re-adds `embedding_json JSON` and reconstructs values from the vector column.
