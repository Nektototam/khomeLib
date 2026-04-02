# Data Model: Catalog frontend MVP

## Entities

### CatalogQueryState

- `q: string | null` — простой текстовый поисковый запрос
- `limit: number` — размер страницы каталога
- `offset: number` — смещение для backend пагинации
- `page: number` — производное UI-представление текущей страницы

**Validation rules**:

- `q` trim-ится; пустая строка трактуется как отсутствие фильтра
- `limit` должен быть положительным целым числом
- `offset` должен быть неотрицательным
- при изменении `q` `offset` сбрасывается к `0`

### ContentItemSummary

- `id: UUID`
- `content_type: "book" | "document"`
- `title: string`
- `language: string | null`
- `publication_year: number | null`
- `summary: string | null`
- `has_text: boolean`
- `has_cover: boolean`
- `metadata_quality: "raw" | "normalized" | "verified"`
- `primary_file: PrimaryFileSummary | null`
- `cover_url: string | null`

### PrimaryFileSummary

- `id: UUID`
- `media_format: string`
- `storage_root_id: UUID`

### ContentItemDetail

- `id: UUID`
- `content_type: "book" | "document"`
- `title: string`
- `summary: string | null`
- `annotation: string | null`
- `description: string | null`
- `metadata_quality: string`
- `contributors: Contributor[]`
- `genres: string[]`
- `tags: string[]`
- `book_details: object | null`
- `document_details: object | null`
- `files: ContentFileSummary[]`

### ContentFileSummary

- `id: UUID`
- `storage_root_id: UUID`
- `file_name: string`
- `media_format: string | null`
- `mime_type: string | null`
- `is_primary: boolean`
- `is_available: boolean`
- `download_url: string` (frontend-derived from `id` and API contract)

**Validation rules**:

- `download_url` строится только для файлов, доступных к скачиванию
- недоступный файл отображается как non-actionable entry

### TextStatus

- `content_item_id: UUID`
- `has_text: boolean`
- `chunk_count: number`
- `embedding_status: "not-indexed" | "pending" | "ready" | "error" | "partial"`

**Interpretation rules**:

- `has_text = false` и `chunk_count = 0` -> материал ещё не готов для reader/AI
- `has_text = true` и `chunk_count > 0` -> есть persisted text layer
- `embedding_status` отображается как secondary readiness indicator, не как blocker для browse

## Relationships

- Один `CatalogQueryState` управляет одной list view с paginated `ContentItemSummary[]`
- Один `ContentItemSummary` ведёт к одному `ContentItemDetail`
- Один `ContentItemDetail` содержит `0..n` `ContentFileSummary`
- Один `ContentItemDetail` имеет ровно один `TextStatus` для UI-индикатора готовности

## State Transitions

### Catalog list state

`idle -> loading -> loaded | empty | error`

- При изменении `q` или страницы state возвращается в `loading`
- Если `total = 0`, используется `empty`

### Detail page state

`idle -> loading -> loaded | not_found | error`

- `loaded` включает подзапросы `files` и `text-status`
- Если detail найден, но secondary data не загрузились, страница остаётся `loaded` с локальными warning/error blocks для отдельных секций

### Text readiness state

`unknown -> not-indexed | pending | ready | partial | error`

- это derived UI-state поверх backend `TextStatus`