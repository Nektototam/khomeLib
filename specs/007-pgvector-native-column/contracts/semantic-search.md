# Contract: Semantic Search — pgvector Query Path

**Feature**: 007-pgvector-native-column  
**Endpoint**: `POST /api/v1/search/semantic`

---

## Request (unchanged)

```json
{
  "query": "string",
  "filters": { "contentType": ["book"], "language": ["ru"] },
  "limit": 10
}
```

## Response (unchanged)

```json
{
  "query": "string",
  "total": 3,
  "items": [
    {
      "content_item_id": "uuid",
      "title": "string",
      "content_type": "book",
      "source_file_id": "uuid | null",
      "chunk_id": "uuid",
      "semantic_score": 0.9123,
      "reason": "string",
      "snippet": "string",
      "locator": {}
    }
  ]
}
```

---

## Behaviour Change

| Property | Before (JSON path) | After (pgvector path) |
|---|---|---|
| Retrieval | Full table scan → Python cosine loop | SQL `ORDER BY embedding <=> :q LIMIT k*3` |
| Re-ranking | Python cosine + lexical bonus | Python lexical bonus only (SQL pre-ranks) |
| Score semantics | `cosine_similarity(a, b) + lexical_bonus` | `(1 - cosine_distance) + lexical_bonus` approx. |
| SQLite (tests) | Python cosine on `embedding_json` JSON | Python cosine on `embedding` JSON (same logic) |
| Scale | O(N) per query | O(log N) with HNSW (after future index) |

---

## Score Compatibility Note

`pgvector` cosine distance `<=>` returns values in `[0, 2]` where `0 = identical` and `2 = opposite`.  
Similarity = `1 - cosine_distance(a, b)` for normalized vectors (which is our case — all vectors are L2-normalized by `normalize_vector()`).

The numeric values of `semantic_score` may shift slightly due to floating point ordering vs Python loop. The **ranking** is equivalent for normalized vectors.

---

## Failure Modes

| Condition | Behaviour |
|---|---|
| `KHOMELIB_VECTOR_BACKEND=json` | Not implemented in v1; raises config warning, uses pgvector path |
| pgvector extension missing on PG | `ProgrammingError` at query time → 500 error |
| SQLite / test env | Falls back to Python cosine loop automatically (via dialect check) |
| Dimension mismatch | PostgreSQL raises `ERROR: different vector dimensions` → 500 |
