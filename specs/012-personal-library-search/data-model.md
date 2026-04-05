# Data Model: Поиск по метаданным и полнотекстовый поиск в личной библиотеке

## Entities

### ContentItem (existing + planned metadata-search projection)

- `id: UUID`
- `content_type: "book" | "document"`
- `title: string`
- `language: string | null`
- `publication_year: integer | null`
- `summary: string | null`
- `annotation: string | null`
- `description: string | null`
- `metadata_quality: "raw" | "normalized" | "verified"`
- `searchable_metadata_text: string | null` **(planned)**

**Validation rules**:

- `searchable_metadata_text` MUST contain only normalized bibliographic metadata allowed for global catalog discovery; it MUST NOT contain body text, reader text, OCR dumps, or runtime full-text artifacts.
- The projection MUST be rebuilt from canonical metadata whenever ingestion updates the primary source file.
- The projection MUST include matrix fields marked `Global metadata search = Yes` (title, original title, contributors including translators, series name, annotation/summary, genres, keywords, identifier metadata) and MAY include select exact-match bibliographic labels such as publisher when they remain metadata-only.
- The projection MUST be the only free-text corpus used by global catalog search and OPDS search in this slice.

### ContentFile.raw_metadata_json (existing JSON field with richer FB2 structure)

Planned normalized structure inside the existing JSON field:

- `sourceFormat: string`
- `metadataExtracted: boolean`
- `archiveBacked: boolean`
- `bibliographic:`
  - `titles.original: string | null`
  - `contributors: [{ displayName, role }]`
  - `series.name: string | null`
  - `series.position: number | null`
  - `genres: [{ code: string | null, label: string }]`
  - `keywords: string[]`
  - `languages.current: string | null`
  - `languages.source: string | null`
  - `publication.year: integer | null`
  - `publication.rawDate: string | null`
  - `publisher: string | null`
  - `identifiers: [{ scheme: string, value: string }]`
  - `documentInfo: object`
  - `searchableLabels: string[]`

**Validation rules**:

- The `bibliographic` object MUST preserve the FB2 Metadata Coverage Matrix boundary between normalized searchable metadata and explainable raw metadata.
- `searchableLabels` MUST mirror the metadata fields that feed `ContentItem.searchable_metadata_text`, making the searchable surface explainable without exposing whole-file text.
- Fields marked `No` in the matrix (for example `rawDate`, cover availability, provenance-only document metadata) MUST remain preserved for detail/debug fidelity but MUST NOT be concatenated into global free-text search.

### CatalogBibliographicMetadata (derived API projection)

- `original_title: string | null`
- `contributors: ContributorDto[]` where `role` includes `author` and `translator`
- `genres: string[]`
- `keywords: string[]`
- `series_name: string | null`
- `series_position: float | null`
- `source_language: string | null`
- `publisher: string | null`
- `identifiers: [{ scheme, value }]`
- `raw_publication_date: string | null`
- `raw_metadata_excerpt: object | null`

**Interpretation rules**:

- This is a DTO-level projection for catalog cards/details; it can be built from `ContentItem` fields plus the primary `ContentFile.raw_metadata_json` without introducing a second canonical metadata store.
- Card DTOs should expose the subset required for discovery and compact display; detail DTOs should additionally expose raw/explainable bibliographic tails.
- The projection MUST explicitly label the search scope as catalog metadata, not full text.

### UserContentArtifact (existing row + planned user-scoped search sidecar)

- Existing persisted fields remain: `user_id`, `content_item_id`, `source_file_id`, `storage_path`, `source_signature`, `char_count`, `prepared_segment_count`, `status`, timestamps.
- Planned filesystem sidecars under the same user-scoped artifact directory:
  - `content.txt` (existing)
  - `content.html` (existing when available)
  - `search.json` or equivalent normalized search segment manifest **(planned)**

**Validation rules**:

- Search sidecars MUST be generated only inside `data/runtime/users/{userId}/...` and MUST NOT be copied into shared/global storage.
- Personal search sidecars MUST be rebuildable from the canonical source file or the user-scoped personal copy; they are cache artifacts, not new canonical truth.
- `source_signature` MUST be compared against the current primary `ContentFile.content_signature` to derive freshness before reader and personal full-text flows.

### PersonalTextAvailability (derived per-user projection)

- `content_item_id: UUID`
- `storage_scope: "user-library"`
- `availability_status: "absent" | "ready" | "stale" | "error"`
- `can_search_full_text: boolean`
- `char_count: integer`
- `prepared_segment_count: integer`
- `stored_at: datetime | null`
- `last_accessed_at: datetime | null`

**Validation rules**:

- `availability_status = absent` means the item exists in the global catalog but has not yet been materialized for the current user.
- `availability_status = stale` means the user artifact exists but its `source_signature` no longer matches the current source file signature.
- `can_search_full_text` MUST be true only when the artifact is present, user-scoped, and current enough to search safely.

### PersonalFullTextSearchHit (derived authenticated response)

- `content_item_id: UUID`
- `content_item_title: string`
- `snippet: string`
- `match_count: integer`
- `locator: object`
- `storage_scope: "user-library"`
- `availability_status: "ready" | "stale"`
- `source: "personal-full-text"`

**Validation rules**:

- Every hit MUST originate from a `UserContentArtifact` owned by the current authenticated user.
- Hits MUST NOT be emitted from `content_texts`, `text_chunks`, or another user’s artifacts.
- If a stale artifact cannot be refreshed inline, the response MUST either exclude it from matches or label it explicitly as stale; it must never silently fall back to a global text corpus.

## Relationships

- One `ContentItem` has one or more `ContentFile` rows; the primary file remains the canonical metadata source.
- One `ContentItem` contributes exactly one `searchable_metadata_text` projection used by global metadata discovery.
- One `UserAccount` has `0..n` `UserContentArtifact` rows, each unique per `(user_id, content_item_id)`.
- One `UserContentArtifact` can materialize `0..1` search sidecar manifests for personal full-text search.
- One `PersonalTextAvailability` and many `PersonalFullTextSearchHit` objects are derived per authenticated user from that user’s artifacts only.

## State Transitions

### Catalog metadata lifecycle

- `discovered` → file found in storage root/ZIP.
- `metadata-extracted` → richer FB2 metadata and explainable raw metadata saved.
- `search-projected` → `searchable_metadata_text` refreshed from normalized labels.
- `reingested` → metadata projection updated after source changes.

### Personal artifact lifecycle

- `absent` → no user-scoped copy yet.
- `ready` → personal copy and search sidecar available for reader/full-text search.
- `stale` → source changed since last materialization; refresh required or pending.
- `error` → materialization/search sidecar generation failed.
- `removed` → user deleted the artifact; item disappears from personal full-text scope until re-added/opened again.

## Design Notes

- The model deliberately adds a small metadata-only search projection instead of reusing `content_texts`/`text_chunks`, because the spec rejects whole-library full-text while still requiring rich global discovery.
- `ContentFile.raw_metadata_json` remains the explainable long-tail store; the plan does not require first-class SQL columns for every FB2 field.
- Personal full-text search stays bounded by user-owned filesystem artifacts, which preserves the canonical-source rule (`storage_roots` / ZIP / original files) and keeps searchable text materialization outside shared/global persistence.
