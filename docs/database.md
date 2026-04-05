# Database Design

## Цель

Зафиксировать практичную модель данных для MVP локального AI-книжного сервера, который:
- индексирует книги и документы;
- поддерживает несколько источников хранения (`storage roots`);
- разделяет логическую сущность контента и физические файлы;
- хранит данные для поиска, reader, OPDS и AI retrieval.

## Принципы проектирования

1. **Источник файла не равен логическому объекту.** Одна книга может существовать в нескольких форматах и в нескольких каталогах.
2. **Книги и документы индексируются в общем каталоге.** Для поиска, AI и browse это единое пространство контента.
3. **Специализация хранится отдельно.** Общее — в `content_items`, специфичное — в `book_details` и `document_details`.
4. **Физические файлы отслеживаются отдельно.** Это упрощает дедупликацию, переиндексацию и поддержку нескольких `storage roots`.
5. **AI работает по metadata-only текстовым единицам.** Канонический raw text книги не хранится в основной БД; для retrieval и цитирования используются locator-метаданные, embeddings и пользовательские личные копии runtime-уровня.

## Рекомендуемый подход для MVP

Для MVP предлагается следующая схема:
- единая таблица `content_items` для каталога;
- таблица `storage_roots` для источников хранения;
- таблица `content_files` для физических файлов;
- таблицы-расширения для книг и документов;
- таблицы связей для авторов, жанров, коллекций и AI.

Это даёт достаточно гибкости без преждевременного усложнения модели до уровня библиотечных FRBR-сущностей.

## Основные сущности

### `storage_roots`

Описывает подключённые источники файлов.

Поля:
- `id` UUID PK
- `name` text not null
- `source_type` text not null
- `root_path` text not null
- `is_enabled` boolean not null default true
- `scan_mode` text not null default `scheduled`
- `trust_level` text not null default `normal`
- `priority` integer not null default 100
- `path_case_sensitive` boolean not null default false
- `notes` text null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null
- `last_scan_at` timestamptz null

Ограничения:
- unique(`root_path`)
- check `source_type` in (`nas`, `local`, `external`, `documents`)
- check `scan_mode` in (`scheduled`, `manual`, `watch`)
- check `trust_level` in (`low`, `normal`, `high`)

Назначение:
- хранить реестр всех каталогов, участвующих в индексации;
- задавать приоритет между источниками;
- управлять включением и режимом сканирования.

### `content_items`

Главная логическая сущность каталога.

Поля:
- `id` UUID PK
- `content_type` text not null
- `title` text not null
- `title_sort` text null
- `normalized_title` text null
- `language` text null
- `publication_year` integer null
- `summary` text null
- `annotation` text null
- `description` text null
- `canonical_file_id` UUID null
- `cover_asset_path` text null
- `has_text` boolean not null default false
- `has_cover` boolean not null default false
- `ingest_status` text not null default `pending`
- `metadata_quality` text not null default `raw`
- `dedupe_key` text null
- `source_confidence` numeric(5,2) null
- `is_deleted` boolean not null default false
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

Ограничения:
- check `content_type` in (`book`, `document`)
- check `ingest_status` in (`pending`, `indexed`, `partial`, `error`)
- check `metadata_quality` in (`raw`, `normalized`, `verified`)

Назначение:
- единый каталог для поиска, browse и AI;
- общие поля, которые одинаково применимы к книгам и документам.

### `book_details`

Специфичные поля для книг.

Поля:
- `content_item_id` UUID PK FK -> `content_items.id`
- `series_id` UUID null FK -> `series.id`
- `series_position` numeric(8,2) null
- `original_title` text null
- `publisher` text null
- `isbn` text null
- `book_kind` text null
- `edition_notes` text null

Рекомендуемые значения `book_kind`:
- `fiction`
- `nonfiction`
- `reference`
- `poetry`
- `comics`

### `document_details`

Специфичные поля для документов.

Поля:
- `content_item_id` UUID PK FK -> `content_items.id`
- `document_kind` text null
- `organization` text null
- `document_date` date null
- `subject_area` text null
- `identifier` text null
- `document_notes` text null

Примеры `document_kind`:
- `article`
- `paper`
- `manual`
- `note`
- `report`
- `reference`

### `content_files`

Физические файлы, из которых строится каталог.

Поля:
- `id` UUID PK
- `content_item_id` UUID not null FK -> `content_items.id`
- `storage_root_id` UUID not null FK -> `storage_roots.id`
- `relative_path` text not null
- `absolute_path_cache` text null
- `file_name` text not null
- `extension` text null
- `media_format` text null
- `mime_type` text null
- `file_size_bytes` bigint not null
- `file_mtime` timestamptz not null
- `file_ctime` timestamptz null
- `hash_sha256` text null
- `content_signature` text null
- `parser_name` text null
- `parser_version` text null
- `extract_status` text not null default `pending`
- `is_available` boolean not null default true
- `is_primary` boolean not null default false
- `discovered_at` timestamptz not null
- `indexed_at` timestamptz null
- `last_seen_at` timestamptz null
- `raw_metadata_json` jsonb not null default '{}'
- `parse_error` text null

Ограничения:
- unique(`storage_root_id`, `relative_path`)
- check `extract_status` in (`pending`, `indexed`, `partial`, `error`, `unsupported`)

Назначение:
- отделять физические местоположения от логических сущностей;
- хранить несколько файлов на одну книгу;
- отслеживать перемещения, исчезновение и переиндексацию.

Замечание по release policy:

- `parser_name` и `parser_version` являются частью validation-only version surfaces и должны оставаться пригодными для traceability при проверке `task version:check`.

### `persons`

Универсальная таблица людей, связанных с контентом.

Поля:
- `id` UUID PK
- `display_name` text not null
- `sort_name` text null
- `normalized_name` text null
- `birth_year` integer null
- `death_year` integer null
- `metadata_json` jsonb not null default '{}'
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

### `content_contributors`

Связь контента и людей.

Поля:
- `content_item_id` UUID not null FK -> `content_items.id`
- `person_id` UUID not null FK -> `persons.id`
- `role` text not null
- `position` integer not null default 0

PK:
- (`content_item_id`, `person_id`, `role`)

Примеры ролей:
- `author`
- `translator`
- `editor`
- `compiler`

### `series`

Поля:
- `id` UUID PK
- `name` text not null
- `normalized_name` text null
- `description` text null

### `genres`

Поля:
- `id` UUID PK
- `code` text not null unique
- `label` text not null
- `parent_genre_id` UUID null FK -> `genres.id`

### `content_genres`

Поля:
- `content_item_id` UUID not null FK -> `content_items.id`
- `genre_id` UUID not null FK -> `genres.id`
- `weight` numeric(5,2) null

PK:
- (`content_item_id`, `genre_id`)

### `tags`

Поля:
- `id` UUID PK
- `name` text not null unique
- `tag_type` text not null default `user`

### `content_tags`

Поля:
- `content_item_id` UUID not null FK -> `content_items.id`
- `tag_id` UUID not null FK -> `tags.id`
- `source` text not null default `system`

PK:
- (`content_item_id`, `tag_id`)

## Текст и AI retrieval

### `content_texts`

Хранит metadata-only запись о текстовом представлении файла или логической единицы.

Поля:
- `id` UUID PK
- `content_item_id` UUID not null FK -> `content_items.id`
- `source_file_id` UUID null FK -> `content_files.id`
- `text_version` integer not null default 1
- `extraction_method` text null
- `language` text null
- `full_text` text null
- `char_count` integer not null default 0
- `token_estimate` integer not null default 0
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

Замечание:
- В текущей стратегии raw text в БД не хранится: `full_text` зарезервирован для совместимости/миграции, но новые ingestion paths оставляют его `NULL`.

### `text_chunks`

Metadata-only текстовые единицы для поиска, embeddings и reader-навигации.

Поля:
- `id` UUID PK
- `content_text_id` UUID not null FK -> `content_texts.id`
- `content_item_id` UUID not null FK -> `content_items.id`
- `chunk_index` integer not null
- `section_label` text null
- `locator_json` jsonb not null default '{}'
- `chunk_text` text not null
- `char_start` integer null
- `char_end` integer null
- `token_count` integer not null default 0
- `embedding_status` text not null default `pending`
- `created_at` timestamptz not null

Ограничения:
- unique(`content_text_id`, `chunk_index`)
- check `embedding_status` in (`pending`, `ready`, `error`, `skipped`)

Замечание:
- В текущем runtime `chunk_text` не является каноническим persisted source книги и после scrub/migration может оставаться пустым техническим полем совместимости; reader и snippets восстанавливают фактический текст из личной копии пользователя или из исходного файла runtime-способом.

### `chunk_embeddings`

В текущем MVP хранит persisted embedding payload, связанный с `text_chunks`.

Поля:
- `chunk_id` UUID PK FK -> `text_chunks.id`
- `model_name` text not null
- `embedding_json` json/jsonb not null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

Замечание:
- локальный MVP использует deterministic embedding representation, совместимую с SQLite-тестами и простым PostgreSQL storage;
- позже таблица может быть адаптирована под `pgvector` или внешний vector store без смены связи `chunk_id -> vector artifact`.

### `user_content_artifacts`

Метаданные личных reader-копий, материализованных для конкретного пользователя.

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `user_accounts.id`
- `content_item_id` UUID not null FK -> `content_items.id`
- `source_file_id` UUID null FK -> `content_files.id`
- `storage_path` text not null
- `source_signature` text null
- `media_format` text null
- `mime_type` text null
- `language` text null
- `extraction_method` text null
- `char_count` integer not null default 0
- `prepared_segment_count` integer not null default 0
- `status` text not null default `ready`
- `created_at` timestamptz not null
- `updated_at` timestamptz not null
- `last_accessed_at` timestamptz not null

Назначение:
- таблица хранит только metadata и путь к файловой личной копии;
- сама копия текста лежит на файловой системе в user-scoped area, а не в PostgreSQL.

## Reader и пользовательские данные

Текущая реализованная auth/personalization-модель для feature `011-auth-personalization` использует более явные таблицы, чем ранний эскиз ниже:

### `user_accounts`

Поля MVP:
- `id` UUID PK
- `username` text unique not null
- `password_hash` text not null
- `is_admin` boolean not null
- `is_active` boolean not null
- `last_login_at` timestamptz null
- `disabled_at` timestamptz null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

### `user_sessions`

Поля MVP:
- `id` UUID PK
- `user_id` UUID FK -> `user_accounts.id`
- `session_token_hash` text unique not null
- `expires_at` timestamptz not null
- `last_seen_at` timestamptz not null
- `revoked_at` timestamptz null
- `revoke_reason` text null
- `created_at` timestamptz not null

Назначение:
- revocable backend sessions для web UI;
- forced logout при disable аккаунта и чувствительных admin-изменениях.

### `user_reader_states`

Поля MVP:
- `id` UUID PK
- `user_id` UUID FK -> `user_accounts.id`
- `content_item_id` UUID FK -> `content_items.id`
- `current_locator_json` jsonb not null default '{}'
- `progress_percent` numeric/float not null default 0
- `first_opened_at` timestamptz null
- `last_opened_at` timestamptz null
- `completed_at` timestamptz null
- `open_count` integer not null default 0
- `view_preferences_json` jsonb not null default '{}'

Назначение:
- per-user continue-reading и recent-reading контекст;
- изоляция reader state между разными аккаунтами на одном deployment.

### `users`

Поля:
- `id` UUID PK
- `username` text not null unique
- `display_name` text null
- `created_at` timestamptz not null

### `reading_progress`

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `users.id`
- `content_item_id` UUID not null FK -> `content_items.id`
- `source_file_id` UUID null FK -> `content_files.id`
- `progress_type` text not null
- `progress_value` text not null
- `percent_estimate` numeric(5,2) null
- `updated_at` timestamptz not null

Ограничение:
- unique(`user_id`, `content_item_id`)

### `bookmarks`

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `users.id`
- `content_item_id` UUID not null FK -> `content_items.id`
- `source_file_id` UUID null FK -> `content_files.id`
- `location_json` jsonb not null default '{}'
- `highlight_text` text null
- `note_text` text null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

### `collections`

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `users.id`
- `name` text not null
- `description` text null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

### `collection_items`

Поля:
- `collection_id` UUID not null FK -> `collections.id`
- `content_item_id` UUID not null FK -> `content_items.id`
- `position` integer not null default 0
- `added_at` timestamptz not null

PK:
- (`collection_id`, `content_item_id`)

## AI interaction и traceability

### `ai_chat_sessions`

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `users.id`
- `scope_type` text not null
- `scope_id` UUID null
- `title` text null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

Примеры `scope_type`:
- `library`
- `content_item`
- `collection`

### `ai_chat_messages`

Поля:
- `id` UUID PK
- `session_id` UUID not null FK -> `ai_chat_sessions.id`
- `role` text not null
- `content` text not null
- `model_name` text null
- `retrieval_json` jsonb not null default '{}'
- `created_at` timestamptz not null

### `ai_message_sources`

Поля:
- `message_id` UUID not null FK -> `ai_chat_messages.id`
- `content_item_id` UUID not null FK -> `content_items.id`
- `text_chunk_id` UUID null FK -> `text_chunks.id`
- `rank` integer not null default 0
- `reason` text null

PK:
- (`message_id`, `content_item_id`, `text_chunk_id`)

Назначение:
- хранить источники, на которые опирался AI-ответ;
- показывать пользователю объяснимость и цитаты.

## Служебные таблицы ingestion

### `scan_jobs`

Поля:
- `id` UUID PK
- `storage_root_id` UUID null FK -> `storage_roots.id`
- `job_type` text not null
- `status` text not null
- `started_at` timestamptz not null
- `finished_at` timestamptz null
- `stats_json` jsonb not null default '{}'
- `error_text` text null

### `ingest_events`

Поля:
- `id` UUID PK
- `content_file_id` UUID not null FK -> `content_files.id`
- `event_type` text not null
- `status` text not null
- `payload_json` jsonb not null default '{}'
- `created_at` timestamptz not null

## Ключевые связи

- один `storage_root` -> много `content_files`
- один `content_item` -> много `content_files`
- один `content_item` -> ноль или одна запись в `book_details`
- один `content_item` -> ноль или одна запись в `document_details`
- один `content_item` -> много `content_contributors`
- один `content_item` -> много `content_genres`
- один `content_item` -> много `text_chunks`
- один `ai_chat_message` -> много `ai_message_sources`

## Ключевые инварианты

1. Каждый физический файл обязан принадлежать ровно одному `storage_root`.
2. Каждый физический файл обязан ссылаться на один `content_item`.
3. Каждый `content_item` обязан иметь `content_type`.
4. Для `content_type = book` желательно наличие записи в `book_details`.
5. Для `content_type = document` желательно наличие записи в `document_details`.
6. Уникальность физического местоположения определяется парой (`storage_root_id`, `relative_path`).
7. Один `content_item` может иметь несколько файлов разных форматов.
8. `canonical_file_id` должен указывать на один из файлов того же `content_item`.
9. Поля traceability parser layer не должны исчезать или меняться silently вне осознанного release decision, потому что входят в проверяемый version surface.

## Индексы, которые стоит сделать сразу

### На `storage_roots`
- unique index on `root_path`
- index on `is_enabled`
- index on `source_type`

### На `content_items`
- index on `content_type`
- index on `normalized_title`
- index on `language`
- index on `publication_year`
- index on `ingest_status`
- GIN / full text index on `title`, `annotation`, `summary`, `description`

### На `content_files`
- unique index on (`storage_root_id`, `relative_path`)
- index on `content_item_id`
- index on `hash_sha256`
- index on `media_format`
- index on `is_primary`
- index on `is_available`

### На `content_contributors`
- index on `person_id`
- index on `role`

### На `text_chunks`
- index on `content_item_id`
- unique index on (`content_text_id`, `chunk_index`)
- index on `embedding_status`
- при необходимости future FTS должен строиться на отдельном derived artifact, а не считать `chunk_text` canonical persisted source

### На пользовательских таблицах
- unique index on `user_reader_states(user_id, content_item_id)`
- unique index on `user_content_artifacts(user_id, content_item_id)`

## Дедупликация

Для MVP рекомендуется двухступенчатая стратегия:

### Уровень 1 — физический дубль
Если совпадает:
- `hash_sha256`,
- размер файла,
- и нормализованный формат,

то это один и тот же физический контент в разных местах хранения.

### Уровень 2 — логический дубль
Если совпадают:
- нормализованное название,
- основной автор,
- год или серия/номер,
- similarity по аннотации,

то файлы могут быть сведены к одному `content_item`.

Важно: логическое объединение лучше сначала делать полуавтоматическим, чтобы не склеить разные издания или разные документы с похожими заголовками.

## Почему не отдельные таблицы `books` и `documents` без общего ядра

Такой вариант слишком рано разрывает каталог на два мира. Для поиска, AI и коллекций удобнее иметь единую сущность `content_item`, потому что:
- пользователь ищет по общему каталогу;
- AI должен отвечать поверх общего индекса;
- документы могут участвовать в рекомендациях и тематических подборках вместе с книгами.

## Что можно отложить до V2

- отдельную модель произведений/изданий (`works` / `editions`);
- полноценную таблицу `publishers`;
- отдельный граф сущностей персонажей, тем и мест;
- вынесение embeddings в отдельный vector store;
- полную event-driven ingest архитектуру.

## Рекомендация для следующего шага

Следующим документом логично создать `docs/api.md`, опираясь на эту схему данных. Особенно важно зафиксировать API для:
- управления `storage_roots`;
- каталога `content_items`;
- выдачи `content_files` и reader endpoints;
- AI chat и выдачи источников.
