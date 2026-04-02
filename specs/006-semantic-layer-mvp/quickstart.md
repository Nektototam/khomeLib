# Quickstart: Semantic layer MVP

## Preconditions

- `postgres` and `redis` are running;
- backend API is available;
- worker is running in daemon mode;
- at least one `storage_root` has been scanned and produced `content_texts` / `text_chunks`.

## Minimal validation path

1. Run a bounded scan for a small library slice so fresh `text_chunks` exist.
2. Start the worker and process embeddings jobs for only a small pending subset.
3. Call semantic search with a natural-language prompt.
4. Call `ai/chat/library` and verify retrieval-backed sources include chunk metadata.

## Suggested smoke dataset

- repository sample files in `data/smoke-library/`;
- limited real UNC archive-backed scan using small `max_files` and `max_archive_members_per_archive` values.

## Expected observable signals

- `text_chunks.embedding_status` moves away from perpetual `pending`;
- semantic search returns ranked results with `semanticScore`;
- AI library chat sources include `chunk_id`, `source_file_id`, snippet, and locator;
- fallback remains usable if embeddings are temporarily unavailable.
