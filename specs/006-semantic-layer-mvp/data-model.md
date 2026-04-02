# Data Model: Semantic layer MVP

## Existing entities reused

### `content_texts`
- already stores normalized full text per source file;
- remains the persisted parent artifact for chunk generation.

### `text_chunks`
- already stores chunk text, token counts, locator info, and `embedding_status`;
- remains the primary retrieval unit for semantic search and AI citations.

## New or expanded entities

### `chunk_embeddings`

Semantic vector data for `text_chunks`.

#### PostgreSQL / `pgvector` variant
- `chunk_id` UUID PK FK -> `text_chunks.id`
- `model_name` text not null
- `embedding` vector not null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

#### External vector store variant
If vector data lives outside PostgreSQL, persisted linkage should still exist locally:
- `chunk_id` UUID PK FK -> `text_chunks.id`
- `model_name` text not null
- `external_point_id` text not null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

### `embedding_jobs` *(optional for MVP, can reuse generic worker job payload first)*

If the worker model needs more explicit persisted observability later, a dedicated job table can be introduced. For the first slice this can stay implicit in worker queue payloads plus `embedding_status`/`ingest_events`.

## State transitions

### `text_chunks.embedding_status`
Allowed values already exist:
- `pending`
- `ready`
- `error`
- `skipped`

### Semantic lifecycle
1. ingestion creates or refreshes `text_chunks`
2. changed chunks become `pending`
3. worker builds embeddings
4. chunk becomes `ready` or `error`
5. semantic search / retrieval uses only `ready` chunks

## Derived states

### Content-item level embedding readiness
Derived from child chunks, for UI and API use:
- `not-indexed` — no text/chunks
- `pending` — chunks exist but none are `ready`
- `partial` — some chunks are `ready`, some `pending`/`error`
- `ready` — all relevant chunks are `ready`
- `error` — all relevant chunks failed

## Retrieval result shape

A semantic result should include:
- `content_item_id`
- `source_file_id` (if applicable)
- `chunk_id`
- `semantic_score`
- `snippet`
- `locator`
- optional `reason` / explanation string

## Model-version concerns

The semantic layer should assume embeddings can be invalidated by:
- chunk text change;
- chunk boundaries change;
- embedding model change;
- vector backend migration.

At minimum, `model_name` must be persisted so stale vectors can be detected and rebuilt.
