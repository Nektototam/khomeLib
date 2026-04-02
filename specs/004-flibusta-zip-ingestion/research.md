# Research: Flibusta ZIP ingestion

## Decision: Support `fb2` inside `.zip` as the first archive-backed ingestion path

### Rationale

- The user's primary library is Flibusta-style and stored mostly in zip archives.
- Current scanner ignores archives entirely, so even minimal zip support unlocks real-world catalog ingestion.
- `fb2` is the dominant high-value format for this library layout, making it the best MVP target.

### Alternatives considered

- **Pre-unzip the whole library manually**: rejected as operationally expensive and brittle.
- **Implement full generic archive ingestion for every nested format immediately**: rejected as too broad for the first slice.

## Decision: Keep archive-backed files non-downloadable until explicit archive-member download support exists

### Rationale

- Existing download flow assumes a real filesystem path and would mislead UI/API consumers for archive members.
- The reader can still work through persisted text artifacts, so direct file download is not required for the first ingestion milestone.

### Alternatives considered

- **Pretend archive members are directly downloadable**: rejected because it would create broken links.
- **Implement archive-member download in the same slice**: rejected as useful but not required to unblock ingestion.

## Decision: Encode archive identity in persisted `relative_path` and metadata

### Rationale

- `storage_root_id + relative_path` is already the uniqueness key for `content_files`.
- A stable convention like `archive.zip::inner/path/book.fb2` gives enough identity for idempotent rescans and diagnostics.
- Extra archive info can also live in `raw_metadata_json` for debugging and future evolution.

### Alternatives considered

- **Add new database columns immediately for archive path / member path**: rejected for MVP to avoid a schema migration before validating the convention.
- **Store only archive path and discard inner member path**: rejected because it loses uniqueness and traceability.
