# Quickstart: Quality Improvements — Batch 1

**Feature**: 007-quality-improvements

---

## Prerequisites

- PostgreSQL running (via `infra/docker-compose.yml` or local)
- `uv` installed, test suite usable via SQLite

---

## 1. Run migrations (local PG)

```bash
cd backend
uv run alembic upgrade head
```

Migration `20260403_0006` adds `ix_content_items_fts_simple` GIN index.

---

## 2. Run tests (SQLite, fast)

```bash
cd backend
uv run pytest tests/ -q
# Expected: 54 passed
```

---

## 3. Verify Admin Auth

### Enabled (set password first)

```bash
# In .env or inline:
export KHOMELIB_ADMIN_PASSWORD=secret

# Without credentials → 401
curl -i -X POST http://localhost:8000/api/v1/admin/scan \
  -H "Content-Type: application/json" \
  -d '{"mode":"quick"}'

# With correct credentials → 202
curl -i -u admin:secret -X POST http://localhost:8000/api/v1/admin/scan \
  -H "Content-Type: application/json" \
  -d '{"mode":"quick"}'
```

### Disabled (default)

```bash
# KHOMELIB_ADMIN_PASSWORD not set → no auth required
curl -i -X POST http://localhost:8000/api/v1/admin/scan \
  -H "Content-Type: application/json" \
  -d '{"mode":"quick"}'
# Expected: 202
```

---

## 4. Verify DB-Level Pagination

```bash
# Check SQL with pg trace or add ?limit=1 and verify total != 1
curl "http://localhost:8000/api/v1/content-items?limit=5&offset=0" | python -m json.tool
# "total" should match full count, not just 5
```

---

## 5. Verify FTS Search (PostgreSQL)

```bash
# After Alembic upgrade:
psql -c "EXPLAIN SELECT id FROM content_items WHERE to_tsvector('simple', coalesce(title,'')) @@ plainto_tsquery('simple', 'стругацкий');"
# Should show "Bitmap Index Scan on ix_content_items_fts_simple"
```

---

## 6. Verify started_at Fix

```bash
# Enqueue a scan, then check the job timestamp:
JOB=$(curl -s -u admin:secret -X POST http://localhost:8000/api/v1/admin/scan \
  -H "Content-Type: application/json" \
  -d '{"mode":"quick"}' | python -c "import sys,json; print(json.load(sys.stdin)['job_id'])")

# started_at should be null or equal to enqueued time initially
curl http://localhost:8000/api/v1/admin/scan-jobs/$JOB | python -m json.tool
# After worker runs: started_at should be >= enqueued_at
```

---

## 7. Lint check

```bash
cd backend
uv run ruff check app/
# Expected: All checks passed!
```
