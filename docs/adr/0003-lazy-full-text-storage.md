# ADR 0003: Metadata-Only Text Storage and Personal Reading Copies

## Status
Accepted

## Context
Библиотека содержит ~600 К – 1,5 М книг (520 ГБ в формате Flibusta). Для такого объёма хранение полного текста в PostgreSQL слишком дорого и создаёт ложную архитектурную зависимость: reader и AI начинают опираться на БД как на primary text store, хотя canonical source остаётся исходный файл на storage root. Дополнительно продуктовая модель требует, чтобы открытая пользователем книга попадала в его личную область и сохранялась там, а не в shared persisted text layer.

## Decision
- При ingestion raw text **не сохраняется в БД**: `content_texts.full_text` остаётся `NULL`, а canonical source книги остаётся исходный файл на storage root.
- `content_texts` сохраняет только metadata-only слой: `char_count`, `token_estimate`, `extraction_method`, `language` и связанные дешёвые признаки.
- Semantic search использует metadata-aware embeddings на уровне `content_item` и не требует persisted text-unit таблиц.
- Reader требует аутентифицированного пользователя и при первом открытии materializes текст в **личную область пользователя** (`user_content_artifacts` + файловый artifact на диске), не превращая PostgreSQL в text blob store.
- Личная копия хранится до явного удаления пользователем и используется как retained reader source при последующих открытиях.
- Transitional fallback из legacy `content_texts.full_text` допустим только как миграционный путь для уже существующих записей; новые ingestion paths не должны писать raw text в БД.

## Consequences
### Positive
- Экономится значительный объём PostgreSQL storage и WAL/backup overhead.
- Ingestion остаётся дешёвым и не пишет большие текстовые blobs.
- Reader получает продуктово корректную модель: открытая книга становится частью личной области пользователя.
- База хранит объяснимую operational truth о сканировании, но не превращается в warehouse для книжных текстов.

### Negative
- Первое открытие reader может быть медленнее из-за materialization в личную область.
- Reader теперь auth-aware, потому что личная копия принадлежит пользователю.
- Появляется новый жизненный цикл личных копий: создание, повторное использование, явное удаление.
