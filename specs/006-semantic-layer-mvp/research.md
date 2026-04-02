# Research: Semantic layer MVP

## Decision: Build semantic layer on top of persisted `text_chunks`

### Rationale

- `content_texts` and `text_chunks` already exist and are the project’s persisted ingestion truth.
- The current AI and reader layers already depend on these persisted artifacts.
- Reusing them avoids request-time text reconstruction and aligns with the repository constitution.

### Alternatives considered

- **Generate embeddings from full files on demand**: rejected because it bypasses the existing persisted ingestion model.
- **Embed only `content_items` summaries first**: rejected because summary-only embeddings are too weak for retrieval-backed AI answers.

## Decision: Start with `pgvector` as the primary MVP backend

### Rationale

- The repository already declares `pgvector` as the default vector backend and the local infra is built around PostgreSQL.
- Using PostgreSQL first keeps the MVP operationally simple and reduces the number of moving pieces.
- The design should still preserve a later migration path to Qdrant or another external vector store.

### Alternatives considered

- **Start immediately with Qdrant**: rejected because it adds operational complexity before the retrieval product value is proven.
- **Do not persist vectors at all and call an embedding provider at query time**: rejected because semantic search needs stable, queryable indexed vectors.

## Decision: Treat embeddings as a background worker stage, not a request-time step

### Rationale

- Embedding generation is slower and more failure-prone than the current browse/read API expectations.
- The project now has a worker/queue path that is a natural place for embeddings jobs.
- This keeps catalog and reader flows responsive even while embeddings lag behind.

### Alternatives considered

- **Build embeddings inline during `admin/scan`**: rejected because it would reintroduce long, fragile scan jobs.
- **Build embeddings inline during semantic search**: rejected because it would create inconsistent latency and poor caching behavior.

## Decision: Semantic search and AI chat should degrade gracefully to metadata fallback

### Rationale

- The current AI API already works in a metadata-only mode and should not regress when semantic infrastructure is unavailable.
- A partial or temporarily unhealthy semantic layer should reduce relevance quality, not destroy the product’s baseline behavior.
- This is especially important while the embeddings pipeline is still warming up or recovering.

### Alternatives considered

- **Hard-fail when embeddings are unavailable**: rejected because it would make the AI/user-facing surface brittle.
- **Hide all AI features until semantic retrieval is perfect**: rejected because a useful fallback already exists.

## Decision: Scope the first semantic slice to library-level retrieval, not full book-level RAG

### Rationale

- The roadmap separates library-level AI MVP from richer book-level intelligence.
- Library semantic search and library chat with chunk sources are already valuable and independently testable.
- This keeps the slice product-focused and implementable without pulling in bookmarks, reader progress, or advanced prompt orchestration.

### Alternatives considered

- **Jump directly to full book-level quoted RAG**: rejected as too wide for the next slice.
- **Ship embeddings without any user-visible semantic endpoint**: rejected because a vertical slice should expose clear user/operator value.

## Decision: Keep retrieval source contracts explainable

### Rationale

- The API docs already expect `semanticScore`, source snippets, and retrieval-backed explanations.
- Explainability matters both for user trust and for diagnosing relevance problems during MVP tuning.
- `chunk_id`, `source_file_id`, and locator data are already aligned with the existing schema direction.

### Alternatives considered

- **Return opaque scores only**: rejected because it makes relevance tuning and debugging too hard.
- **Return only `content_item_id` without chunk linkage**: rejected because AI answers need more concrete provenance.
