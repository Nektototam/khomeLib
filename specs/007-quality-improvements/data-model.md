# Data Model: Quality Improvements — Batch 1

**Feature**: 007-quality-improvements
**Date**: 2026-04-02

---

## Storage Changes

### No new tables in this slice.

Этот slice не создаёт новых таблиц. Изменения затрагивают:
1. GIN-индекс на `content_items` (миграция `20260403_0006`)
2. Семантика поля `scan_jobs.started_at`
3. Новые env-based settings (без DB-колонок)

---

## Migration: `20260403_0006_add_fts_index_on_content_items`

| | |
|---|---|
| **Revision** | `20260403_0006` |
| **Depends on** | `20260402_0005` |

### DDL (upgrade)

```sql
CREATE INDEX IF NOT EXISTS ix_content_items_fts_simple
ON content_items
USING GIN (
    to_tsvector(
        'simple',
        coalesce(title, '') || ' ' ||
        coalesce(summary, '') || ' ' ||
        coalesce(annotation, '') || ' ' ||
        coalesce(description, '')
    )
);
```

### DDL (downgrade)

```sql
DROP INDEX IF EXISTS ix_content_items_fts_simple;
```

### Characteristics

| Property | Value |
|---|---|
| Index type | GIN (Generalized Inverted Index) |
| FTS config | `simple` (no stemming, language-agnostic) |
| Columns covered | `title`, `summary`, `annotation`, `description` |
| NULL handling | `coalesce(..., '')` — NULLs treated as empty string |
| Future: russian config | Separate index + migration; simple remains for fallback |

---

## Settings Changes (no DB migration required)

### `app/core/config.py` — New fields

| Field | Env Var | Type | Default | Purpose |
|---|---|---|---|---|
| `debug` | `KHOMELIB_DEBUG` | `bool` | **`False`** (was `True`) | Secure default |
| `admin_username` | `KHOMELIB_ADMIN_USERNAME` | `str` | `"admin"` | Admin Basic Auth username |
| `admin_password` | `KHOMELIB_ADMIN_PASSWORD` | `str` | `""` | Admin Basic Auth password. Empty = auth disabled |

---

## scan_jobs: semantic change to started_at

| Field | Before | After |
|---|---|---|
| `started_at` | Set to `datetime.now(UTC)` when job is **enqueued** | Set to `datetime.now(UTC)` when worker **begins processing** |

This is a semantic fix, not a schema change. The column type and constraints are unchanged.
`finished_at` is unchanged (worker sets it when done).

### Lifecycle after fix

```
enqueue  →  worker picks up  →  started_at set  →  run_basic_scan  →  finished_at set
              (was here ↑)         (now here ↑)
```

---

## Entity Summary (unchanged structure)

```
content_items
├── id, title, summary, annotation, description  ← FTS columns
└── [+ ix_content_items_fts_simple GIN index]

scan_jobs
├── started_at  ← semantic fix: now reflects actual processing start
└── finished_at (unchanged)

settings (env-based, no DB)
├── debug: bool = False
├── admin_username: str = "admin"
└── admin_password: str = ""  ← empty = no auth
```
