# Research: Поиск по метаданным и полнотекстовый поиск в личной библиотеке

## Decision: Replace global catalog text search with a metadata-only search projection on `ContentItem`

### Rationale

- The current catalog path still routes `q` through `backend/app/services/content_items.py::_build_text_search_clause`, which today searches only a small shared text projection (`title`, `summary`, `annotation`, `description`) and is conceptually too close to a global text layer for the new spec.
- The feature explicitly rejects whole-library full-text corpus building, OpenSearch-scale indexing, and hidden fallback to global text search, but it still requires rich global discovery.
- A compact `searchable_metadata_text` projection on `ContentItem` is the smallest durable compromise: it is metadata-only, queryable in PostgreSQL and SQLite-friendly tests, and decouples catalog search from `content_texts` / `text_chunks`.

### Alternatives considered

- **Keep searching `ContentItem.title/summary/annotation/description` only**: rejected because the FB2 Metadata Coverage Matrix requires discovery by translators, original title, genres, keywords, and identifier metadata.
- **Search directly over `ContentFile.raw_metadata_json` with dialect-specific JSON queries everywhere**: rejected because it would complicate PostgreSQL/SQLite parity and make the searchable surface harder to explain and test.

## Decision: Expand FB2 extraction into two explicit layers — normalized searchable metadata and explainable raw bibliographic metadata

### Rationale

- The spec now includes an FB2 Metadata Coverage Matrix, which explicitly separates fields that must influence global discovery from fields that only need preservation for fidelity and future enrichment.
- The current implementation stores only a minimal subset for FB2 (`title`, `summary`, `language`, `publication_year`, cover flag, authors, one series) and therefore cannot sustain a metadata-only catalog strategy.
- Using `ContentFile.raw_metadata_json` as the explainable long-tail store while lifting a curated subset into normalized DTO/search projections preserves fidelity without requiring first-class SQL columns for every bibliographic field.

### Alternatives considered

- **Add dedicated SQL columns for every FB2 metadata field**: rejected because it would overfit the first format-specific enrichment pass and add schema churn disproportionate to the current slice.
- **Keep all new FB2 fields only in raw JSON and do not normalize them for search**: rejected because the spec requires users to discover books by original title, translators, genres, and other high-value bibliographic labels.

## Decision: Keep canonical text in storage roots / ZIP / source files and allow searchable text materialization only in `UserContentArtifact` directories

### Rationale

- The constitution and recent repository decisions already establish that PostgreSQL `content_texts` / `text_chunks` are metadata-only operational artifacts, not the canonical runtime reader source.
- The feature requires personal full-text search, but only inside the current user's personal library; user-scoped filesystem artifacts already exist and are the correct layer to extend.
- Generating a small search sidecar next to the personal copy keeps the searchable text local to the user, rebuildable, and outside the shared/global corpus.

### Alternatives considered

- **Reuse global `content_texts` / `text_chunks` for personal full-text search**: rejected because that would preserve a hidden global text dependency and violate the user-scoped storage rule.
- **Persist a new shared full-text index table in PostgreSQL**: rejected because it recreates the whole-library text corpus the feature is explicitly avoiding.

## Decision: Expose personal full-text search through an authenticated `/me/search/full-text` contract with explicit scope labeling

### Rationale

- The user experience must clearly distinguish global catalog metadata search from personal full-text search.
- A dedicated `/me` route keeps the scope obvious in both code and product terms, lines up with existing personalization endpoints, and makes authentication mandatory by construction.
- Returning `search_scope = personal-full-text`, `storage_scope = user-library`, and snippet-based hits makes it impossible to confuse this mode with global catalog discovery.

### Alternatives considered

- **Overload `/content-items` with a mode flag**: rejected because it would blur public catalog semantics with authenticated user-scoped text search.
- **Keep personal full-text search only as an implicit reader capability without a dedicated endpoint**: rejected because the spec requires an explicit searchable user workflow and explainable empty states.

## Decision: Detect stale personal copies by comparing `UserContentArtifact.source_signature` to the current primary source signature and refresh lazily

### Rationale

- The existing `UserContentArtifact` model already stores `source_signature`, which can be compared to `ContentFile.content_signature` without adding a new persistence primitive.
- The spec requires that stale personal copies are not hidden; the system must either refresh them or clearly say that the user copy is out of date.
- A lazy freshness check on reader open and personal-search execution is the smallest implementation that remains correct for a local deployment.

### Alternatives considered

- **Ignore source drift and keep serving old user copies silently**: rejected because it violates FR-013 and makes the provenance boundary opaque.
- **Build a background whole-library stale-copy reconciliation job first**: rejected because it adds asynchronous orchestration before the synchronous user-scoped flow is proven.

## Decision: Remove catalog reliance on global semantic preview and other hidden global text fallbacks in this slice

### Rationale

- The current frontend `frontend/app/catalog/page.tsx` still calls `searchSemanticContent`, and `backend/app/services/semantic.py` ranks against globally prepared text chunks.
- Even if that route is useful elsewhere, continuing to surface it alongside catalog search would contradict the new product promise that global search remains metadata-only.
- The cleanest slice boundary is to stop invoking semantic/global-text helpers from catalog discovery, label the catalog explicitly as metadata-only, and reserve personal text search for the authenticated personal-library surface.

### Alternatives considered

- **Leave semantic preview in catalog as an optional enhancement**: rejected because it would be a hidden global-text fallback in practice.
- **Delete all semantic infrastructure in the same slice**: rejected because the feature only needs to remove it from global catalog discovery, not redesign every AI path immediately.
