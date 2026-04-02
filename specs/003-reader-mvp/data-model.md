# Data Model: Reader MVP

## Entities

### ReaderDescriptor

- `content_item_id: UUID`
- `title: string`
- `reader_type: "fb2-html" | "epub-html" | "plain-text" | "pdf-placeholder" | "unavailable"`
- `reader_status: "ready" | "fallback" | "pending" | "unavailable"`
- `source_file_id: UUID | null`
- `source_format: string | null`
- `has_text: boolean`
- `content_text_id: UUID | null`
- `content: ReaderContent | null`
- `locator_seeds: ReaderLocatorSeed[]`
- `chapters: ReaderChapter[]`
- `status_message: string | null`

**Validation rules**:

- `content` MUST be present when `reader_status` is `ready` or `fallback`.
- `content_text_id` MUST reference a persisted `content_texts` row when `has_text = true`.
- `reader_type = "plain-text"` is allowed for `fb2`/`epub` items when only fallback rendering is currently available.

### ReaderContent

- `mime_type: "text/html" | "text/plain"`
- `text: string`
- `char_count: number`
- `language: string | null`
- `extraction_method: string | null`

**Interpretation rules**:

- `text/html` is an MVP-friendly readable projection produced from persisted text, not necessarily original source markup.
- `text/plain` is the lowest common fallback for readable persisted text.

### ReaderLocatorSeed

- `chunk_index: number`
- `label: string | null`
- `char_start: number | null`
- `char_end: number | null`
- `locator: object`

**Validation rules**:

- locator seeds come from persisted `text_chunks`.
- ordering follows `chunk_index ASC`.

### ReaderChapter

- `id: string`
- `title: string`
- `locator_seed_index: number | null`

**MVP note**:

- the chapter list may be empty initially; the schema exists to keep the contract evolution-friendly.

## Relationships

- One `ContentItem` has `0..n` `ContentFile` entries.
- One `ContentItem` has `0..n` `ContentText` entries, with one preferred text source selected for reader use.
- One `ContentText` has `0..n` `TextChunk` entries used as `ReaderLocatorSeed` values.
- One `ReaderDescriptor` is produced per requested `ContentItem` and references the chosen file/text artifacts.

## State Mapping

### Reader readiness mapping

- no source file + no persisted text -> `reader_status = unavailable`
- source file exists + no persisted text yet -> `reader_status = pending`
- persisted text exists + format-specific reader type exists -> `reader_status = ready`
- persisted text exists + only generic text rendering is possible -> `reader_status = fallback`

### Reader type mapping

- primary file `fb2` -> `fb2-html`
- primary file `epub` -> `epub-html`
- any readable persisted text without richer renderer -> `plain-text`
- primary file `pdf` without proper browser reader in MVP -> `pdf-placeholder`
- no usable input -> `unavailable`
