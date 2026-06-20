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

## AI interaction, conversational memory и traceability

Ранний эскиз `ai_chat_sessions` / `ai_chat_messages` заменён в spec 022 на server-authoritative conversational memory. История живёт в PostgreSQL и всегда фильтруется по `user_id`; JSONL-прототип в `data/conversation-history/` больше не является активным хранилищем.

### `conversations`

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `user_accounts.id` on delete cascade
- `title` text null
- `content_item_id` UUID null FK -> `content_items.id` on delete set null
- `is_archived` boolean not null default false
- `created_at` timestamptz not null
- `updated_at` timestamptz not null
- `last_activity_at` timestamptz not null

Назначение:
- один chat thread текущего пользователя;
- восстановление `/chat` через `GET /api/v1/ai/conversations`;
- optional привязка к книге/документу, когда thread возник из reader handoff.

### `conversation_turns`

Поля:
- `id` UUID PK
- `conversation_id` UUID not null FK -> `conversations.id` on delete cascade
- `user_id` UUID not null FK -> `user_accounts.id` on delete cascade
- `role` text not null (`user` или `assistant`)
- `content` text not null
- `tool_trace` json null
- `sources` json null
- `created_at` timestamptz not null

Назначение:
- хранить сообщения пользователя и ассистента;
- сохранять tool/retrieval traceability для explainability и eval;
- возвращать bounded history в conversation detail API.

### `conversation_turn_embeddings`

PostgreSQL-only таблица из Alembic migration, не моделируется в ORM `Base`, чтобы SQLite unit tests могли создавать схему без pgvector.

Поля:
- `turn_id` UUID PK/FK -> `conversation_turns.id` on delete cascade
- `user_id` UUID not null FK -> `user_accounts.id` on delete cascade
- `model_name` text not null
- `embedding` vector(64) not null

Назначение:
- semantic recall по прошлым turns пользователя;
- HNSW cosine index для pgvector;
- изоляция recall по `user_id`.

### `user_notes`

Поля:
- `id` UUID PK
- `user_id` UUID not null FK -> `user_accounts.id` on delete cascade
- `content_item_id` UUID not null FK -> `content_items.id` on delete cascade
- `kind` text not null (`note` или `highlight`)
- `body` text not null
- `locator` json null
- `source` text null
- `created_at` timestamptz not null
- `updated_at` timestamptz not null

Назначение:
- явные заметки и выделения из reader или chat `suggest_action`;
- Level 0 personal context для conversational retrieval;
- user-scoped доступ без смешивания заметок разных пользователей.

### `user_profiles`

Поля:
- `user_id` UUID PK/FK -> `user_accounts.id` on delete cascade
- `profile_json` json not null default `{}`
- `updated_at` timestamptz not null

Назначение:
- derived long-term signals для AI companion: recurring themes, preferences, engagement patterns;
- хранит структурные сигналы, а не raw text;
- используется в prompts и weighting в `MemoryService`.

## Служебные таблицы ingestion

### `scan_jobs`

Поля:
- `id` UUID PK
- `storage_root_id` UUID null FK -> `storage_roots.id`
- `job_type` text not null
- `mode` text not null (`full` или `incremental`)
- `status` text not null
- `started_at` timestamptz not null
- `heartbeat_at` timestamptz null
- `finished_at` timestamptz null
- `stats` json/jsonb not null default '{}'
- `request_payload_json` json/jsonb not null default '{}'
- `checkpoint_json` json/jsonb null
- `control_request_json` json/jsonb null
- `archived_at` timestamptz null

Назначение:
- persisted scan queue state для `/api/v1/admin/scan-jobs`;
- lifecycle controls (`pause`, `cancel`, `resume`) через status + control request;
- bounded scan options сохраняются в request payload для audit/retry.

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
- один `content_item` -> много `content_texts`
- один `user_account` -> много `conversations`
- один `conversation` -> много `conversation_turns`
- один `conversation_turn` -> ноль или один `conversation_turn_embeddings`
- один `user_account` -> ноль или один `user_profiles`
- один `user_account` -> много `user_notes`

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
- GIN / full text index on `searchable_metadata_text` metadata projection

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

### На пользовательских таблицах
- unique index on `user_reader_states(user_id, content_item_id)`
- unique index on `user_content_artifacts(user_id, content_item_id)`
- index on `conversations(user_id, last_activity_at)`
- index on `conversation_turns(conversation_id, created_at)`
- index on `conversation_turns(user_id, created_at)`
- index on `conversation_turn_embeddings(user_id)`
- HNSW index on `conversation_turn_embeddings.embedding`
- index on `user_notes(user_id, created_at)`
- index on `user_notes(user_id, content_item_id)`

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
