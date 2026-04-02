# Contract: Reader Chunked API

**Feature**: 008-reader-chunked-api  
**Endpoint**: `GET /api/v1/content-items/{content_item_id}/read`

---

## Request

### Query parameters

| Name | Type | Default | Validation |
|---|---|---|---|
| `chunk_offset` | `integer` | `0` | `>= 0` |
| `chunk_limit` | `integer` | `20` | `1..100` |

Example:

```http
GET /api/v1/content-items/3fa85f64-5717-4562-b3fc-2c963f66afa6/read?chunk_offset=20&chunk_limit=20
```

---

## Response: chunked reader item

```json
{
  "content_item_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "title": "Roadside Picnic",
  "reader_type": "fb2-html",
  "reader_status": "ready",
  "source_file_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "source_format": "fb2",
  "has_text": true,
  "content_text_id": "af5c1f03-8f60-4d05-a1d3-ec9efdb36e8f",
  "content": null,
  "chunks": [
    {
      "chunk_index": 20,
      "section_label": "Chapter 2",
      "chunk_text": "Red looked back at the empty road.",
      "char_start": 612,
      "char_end": 648
    }
  ],
  "total_chunks": 84,
  "chunk_offset": 20,
  "chunk_limit": 20,
  "locator_seeds": [
    {
      "chunk_index": 20,
      "label": "Chapter 2",
      "char_start": 612,
      "char_end": 648,
      "locator": { "chunkIndex": 20 }
    }
  ],
  "chapters": [],
  "status_message": null
}
```

### Behavior notes

- `content` is `null` whenever persisted chunks are available for the preferred text layer.
- `locator_seeds` are scoped to the current chunk page only.
- `chunks` are ordered by `chunk_index` ascending.

---

## Response: backward-compatible fallback item

Used when a renderable `content_text.full_text` exists but persisted chunks do not.

```json
{
  "content_item_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "title": "Stoicism Notes",
  "reader_type": "plain-text",
  "reader_status": "fallback",
  "source_file_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "source_format": "pdf",
  "has_text": true,
  "content_text_id": "af5c1f03-8f60-4d05-a1d3-ec9efdb36e8f",
  "content": {
    "mime_type": "text/plain",
    "text": "Control what you can control.",
    "char_count": 29,
    "language": "en",
    "extraction_method": "pdf-text"
  },
  "chunks": [],
  "total_chunks": 0,
  "chunk_offset": 0,
  "chunk_limit": 20,
  "locator_seeds": [],
  "chapters": [],
  "status_message": "Используется базовое текстовое представление из persisted text layer."
}
```

---

## Response: past-the-end page

```json
{
  "content_item_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "title": "Roadside Picnic",
  "reader_type": "fb2-html",
  "reader_status": "ready",
  "source_file_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "source_format": "fb2",
  "has_text": true,
  "content_text_id": "af5c1f03-8f60-4d05-a1d3-ec9efdb36e8f",
  "content": null,
  "chunks": [],
  "total_chunks": 84,
  "chunk_offset": 999999,
  "chunk_limit": 20,
  "locator_seeds": [],
  "chapters": [],
  "status_message": null
}
```

HTTP status remains `200 OK`.

---

## Validation errors

### Negative offset

```http
GET /api/v1/content-items/{id}/read?chunk_offset=-1&chunk_limit=20
```

Expected result:
- HTTP `422 Unprocessable Entity`

### Oversized limit

```http
GET /api/v1/content-items/{id}/read?chunk_offset=0&chunk_limit=101
```

Expected result:
- HTTP `422 Unprocessable Entity`

---

## Compatibility guarantees

- The endpoint path is unchanged.
- `content` remains in the schema for fallback items.
- Existing `reader_type`, `reader_status`, `source_*`, `chapters`, and `status_message` fields remain available.
- Frontend can migrate incrementally by preferring `chunks[]` when present and falling back to `content` otherwise.
