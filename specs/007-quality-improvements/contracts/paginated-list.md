# Contract: Paginated Content Items List

**Feature**: 007-quality-improvements
**Endpoint**: `GET /api/v1/content-items`

---

## Request

```
GET /api/v1/content-items
  ?q=<search_query>       optional, string
  &limit=<int>            optional, default=20
  &offset=<int>           optional, default=0
```

---

## Response (unchanged schema, fixed semantics)

```json
{
  "items": [...],
  "total": 1234,
  "limit": 20,
  "offset": 40
}
```

| Field | Before (buggy) | After (fixed) |
|---|---|---|
| `total` | `len(all_items)` after Python in-memory load | `COUNT(*)` SQL result |
| `items` | `all_items[offset:offset+limit]` Python slice | SQL `LIMIT limit OFFSET offset` |
| DB queries | 1 full table scan + N selectinloads | 1 COUNT + 1 paginated SELECT with selectinload |

---

## Search Behavior

| Backend | Mechanism |
|---|---|
| PostgreSQL | `to_tsvector('simple', title || summary || annotation || description) @@ plainto_tsquery('simple', q)` |
| SQLite (tests) | `title ILIKE %q% OR summary ILIKE %q% OR ...` |

---

## Correctness Guarantee

- `total` is **always** consistent with the WHERE filters applied to `items`.
- Incrementing `offset` by `limit` produces non-overlapping, exhaustive pages.
- Empty result: `{"items": [], "total": 0, "limit": 20, "offset": 0}`.

---

## Implementation Reference

- `backend/app/services/content_items.py` — `list_content_items(db, q, limit, offset) → tuple[list[ContentItem], int]`
- `backend/app/api/routes/content_items.py` — `GET /content-items` handler
