# Tasks: Semantic layer MVP

## Phase 1 - Contracts and storage

- [x] Finalize semantic API contracts for `POST /api/v1/search/semantic` and retrieval-backed `ai/chat/library` sources.
- [x] Add or confirm persisted storage for `chunk_embeddings` and model/version linkage.
- [x] Define invalidation rules for stale embeddings when chunk text or model changes.

## Phase 2 - Background embeddings pipeline

- [x] Add worker job payload and execution path for pending chunks.
- [x] Implement embedding build/update logic for bounded chunk batches.
- [x] Update `embedding_status` and observability events/stats during processing.

## Phase 3 - Retrieval service

- [x] Implement vector-backend abstraction with `pgvector` as the initial backend.
- [x] Implement semantic retrieval over ready chunks with filters and top-k ranking.
- [x] Return explainable snippets, scores, and locator metadata.

## Phase 4 - AI integration

- [x] Upgrade `ai/chat/library` to use semantic retrieval before metadata fallback.
- [x] Return retrieval-backed `sources` with `chunk_id`, `source_file_id`, snippet, and locator.
- [x] Preserve safe degraded behavior when semantic layer is unavailable or still warming up.

## Phase 5 - Verification and docs

- [x] Add tests for embeddings build, invalidation, and retrieval success/fallback.
- [x] Add tests for semantic search contract and retrieval-backed chat.
- [x] Validate bounded semantic smoke path on repository sample data.
- [x] Validate bounded semantic smoke path on a limited real UNC archive-backed subset.
- [x] Update `docs/api.md`, `docs/database.md`, `docs/ingestion.md`, and operator docs.
