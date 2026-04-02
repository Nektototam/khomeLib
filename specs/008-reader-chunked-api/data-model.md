# Data Model: Reader Chunked API

**Feature**: 008-reader-chunked-api  
**Date**: 2026-04-02

---

## Overview

Spec 008 does **not** introduce new database tables or migrations. It reuses persisted reader artifacts that already exist:

- `content_items`
- `content_files`
- `content_texts`
- `text_chunks`

The feature changes the **API view model** and **frontend reader state**, not the storage schema.

---

## Persisted Source of Truth

### Table: `content_texts`

| Field | Purpose for 008 |
|---|---|
| `id` | Identifies the preferred text layer used by the reader |
| `content_item_id` | Connects the text layer to the reader item |
| `source_file_id` | Lets the reader align text with the chosen primary file |
| `full_text` | Used only for backward-compatible fallback when no chunks exist |
| `char_count` | Supports reader metadata display |
| `language` | Supports metadata display |
| `extraction_method` | Explains how the text was produced |

### Table: `text_chunks`

| Field | Purpose for 008 |
|---|---|
| `content_text_id` | Ties the chunk page to the chosen text layer |
| `content_item_id` | Allows chunk lookup through the item |
| `chunk_index` | Stable ordering key for pagination |
| `section_label` | Human-friendly label for reader/navigation metadata |
| `chunk_text` | Core payload rendered in chunked mode |
| `char_start` / `char_end` | Optional offsets for diagnostics and locators |
| `locator_json` | Existing locator payload reused for `locator_seeds` |

---

## API View Models

### `ReaderChunkPageDto`

Represents one rendered chunk in the current page window.

| Field | Type | Required | Notes |
|---|---|---|---|
| `chunk_index` | `int` | yes | Global index within the chosen `content_text` |
| `section_label` | `str \| None` | no | Copied from `text_chunks.section_label` |
| `chunk_text` | `str` | yes | Visible chunk body |
| `char_start` | `int \| None` | no | Optional offset |
| `char_end` | `int \| None` | no | Optional offset |

### `ReaderDescriptorDto` additions

| Field | Type | Required | Rule |
|---|---|---|---|
| `content` | `ReaderContentDto \| None` | yes | `None` when chunked data exists; populated only when no chunks exist |
| `chunks` | `list[ReaderChunkPageDto]` | yes | Current chunk page, possibly empty |
| `total_chunks` | `int` | yes | Total chunk count for the chosen text layer |
| `chunk_offset` | `int` | yes | Echoes the validated request offset |
| `chunk_limit` | `int` | yes | Echoes the validated request limit |

### `ReaderLocatorSeedDto` behavior change

`locator_seeds` remains in the response but changes semantics in chunked mode:

- only seeds belonging to the current chunk page are returned;
- ordering matches `chunk_index` order in `chunks`;
- when no chunks exist, existing fallback behavior remains unchanged.

---

## Derived Reader Modes

### Mode A: Chunked ready/fallback path

Used when the preferred `content_text` has persisted `text_chunks`.

| Output field | Expected value |
|---|---|
| `content` | `null` |
| `chunks` | current slice of `text_chunks` |
| `total_chunks` | total number of relevant chunks |
| `locator_seeds` | page-scoped only |

### Mode B: Backward-compatible full-text fallback

Used when no relevant chunks exist but a renderable `content_text.full_text` exists.

| Output field | Expected value |
|---|---|
| `content` | populated |
| `chunks` | `[]` |
| `total_chunks` | `0` |
| `locator_seeds` | `[]` or legacy derived values if retained |

### Mode C: Pending/unavailable reader state

Used when neither chunked nor full-text rendering is available.

| Output field | Expected value |
|---|---|
| `content` | `null` |
| `chunks` | `[]` |
| `total_chunks` | `0` |
| `status_message` | explanatory message |

---

## Query Model

### Reader page request

| Parameter | Type | Default | Validation |
|---|---|---|---|
| `chunk_offset` | `int` | `0` | `ge=0` |
| `chunk_limit` | `int` | `20` | `ge=1`, `le=100` |

### Pagination semantics

- `chunk_offset < 0` → `422 Unprocessable Entity`
- `chunk_limit > 100` → `422 Unprocessable Entity`
- `chunk_offset >= total_chunks` → `200 OK` with `chunks=[]`

---

## Frontend Reader State

### URL state

| Key | Purpose |
|---|---|
| `chunk_offset` | Current page start |
| `chunk_limit` | Current page size |

### Local state / restoration

The reader page may store the latest offset in `localStorage` per `content_item_id`, but URL state remains canonical for rendering and refresh.

Recommended storage shape:

```json
{
  "contentItemId": "uuid",
  "chunkOffset": 40,
  "chunkLimit": 20
}
```

---

## No Schema Migration Required

This slice does not require:

- new Alembic revisions,
- table changes,
- backfill jobs,
- new persisted progress models.

All behavior is derived from already persisted reader artifacts.
