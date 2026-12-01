# Architecture Blueprint

## Основные компоненты

### 1. Library Connector
Работает со списком подключённых источников (`storage roots`) и предоставляет единый доступ к файловому дереву.

Поддерживаемые типы источников на первом этапе:
- NAS share;
- локальный каталог на хосте;
- внешний или отдельно примонтированный каталог с документами.

### 2. Scanner
Обнаруживает новые, изменённые и удалённые книги и документы в каждом зарегистрированном источнике. Запускается по расписанию или вручную.

### 3. Ingestion Pipeline
Извлекает rich bibliographic metadata, готовит reader/navigation-метаданные, строит пользовательские text artifacts и нормализует данные для записи в индекс.

### 4. Catalog and Search Service
Отвечает за browse, filters, metadata-only каталог, OPDS-поиск и handoff в личную полнотекстовую библиотеку.

### 5. Reader Service
Позволяет читать книги в браузере, хранить прогресс и закладки, а также materialize user-scoped personal copies вне основной БД.

### 6. OPDS Service
Предоставляет внешний каталог для приложений-читалок.

### 7. AI Service
Даёт semantic search, чат по библиотеке и чат по книге с источниками.

## Целевой стек

- backend/runtime: Python `3.13.x`, `FastAPI`, `SQLAlchemy 2`, `Alembic`, `psycopg 3`, `uvicorn`, `uv`;
- primary database: PostgreSQL `18.x`;
- background runtime: Redis `7.x` + отдельный worker process;
- primary vector layer: `pgvector` на PostgreSQL; `Qdrant` допускается как опциональное расширение, но не считается baseline-зависимостью;
- frontend/runtime: Node.js `26.x`, `Next.js 16.x` (actual pinned in package.json), `React 19`, `TypeScript 5.8`;
- frontend UI baseline для следующего редизайна: `Tailwind CSS`, `Radix UI`, `shadcn/ui`, `react-hook-form`, `Zod`, `TanStack Table`, `Lucide`;
- local model runtime: `Ollama`;
- deployment: контейнерный, с явно pinned image versions.

## Потоки данных

### Индексация
Storage root registry -> Scanner -> parse task -> metadata extraction -> reader/navigation preparation -> DB metadata projection -> optional vector index

### Поиск
User query -> (`/content-items` metadata projection | `/me/search/full-text` user artifacts) -> ranking -> response

### AI chat
User question -> retrieval -> context build -> LLM answer -> cited sources

## Архитектурный принцип

Файлы книг и документов остаются в исходных местах хранения, а локально хранятся индекс, служебные данные, обложки, кэш и AI-артефакты.

Канонический raw text книги не считается частью primary PostgreSQL storage. Общий каталог использует только bibliographic metadata и metadata-only projection `content_items.searchable_metadata_text`, а полнотекстовый поиск живёт только в пользовательских runtime-артефактах личной библиотеки.

Каждая индексируемая сущность должна быть связана с конкретным `storage root`, чтобы система понимала:
- откуда взят файл;
- как проверять его доступность;
- какие правила сканирования и доверия к метаданным применять.

## Platform guardrails

### 1. Не писать платформу там, где есть зрелое решение

Собственная реализация допустима только в доменной логике проекта:
- ingestion и нормализация метаданных;
- reader adapters и locator mapping;
- retrieval/ranking и AI citation flow;
- OPDS-адаптация под структуру библиотеки.

Для платформенных задач проект по умолчанию использует battle-tested библиотеки и не развивает самодельные аналоги:
- UI primitives и accessibility-поведение;
- form validation/state management;
- data table infrastructure;
- формат-специфичный rendering (`epub`, `pdf`) там, где есть зрелые движки;
- auth/task/orchestration framework beyond MVP.

### 2. Политика по фоновых задачах

На текущем этапе baseline для background processing — отдельный Redis-backed worker process. Реализованный runtime scope сейчас ограничен `scan` jobs; `embedding` / `backfill` / `reindex` остаются будущими worker stages и не должны документироваться как активные очереди.

Система сознательно не использует `FastAPI BackgroundTasks` для тяжёлых ingest/semantic операций, потому что они должны жить вне lifecycle HTTP-процесса.

Текущий worker считается MVP runtime и не должен эволюционировать в самодельный универсальный task framework. Если проекту понадобятся несколько из следующих возможностей одновременно:
- retries/backoff;
- delayed или scheduled jobs;
- более 2–3 типов очередей;
- richer routing/throttling/concurrency controls;
- полноценная orchestration между stage'ами;
- расширенная observability worker runtime,

то целевым путём миграции считается `Dramatiq`, а не дальнейшее наращивание собственной очереди.

### 3. Политика версионирования

В проекте различаются несколько уровней версий:
- версия продукта — общий `SemVer` на уровне репозитория и релизов, канонически задаваемый в корневом `version.json`;
- версия API — URL-префиксы `/api/v1` и `/opds/v1`;
- версия схемы БД — через `Alembic` revisions;
- версия parser/extractor logic — через `parser_name` и `parser_version`;
- версия AI runtime — через provider/model/backend/dimensions configuration.

Runtime-сервисы и контейнерные образы должны использовать явно зафиксированные версии; политика проекта — не использовать `latest` для production-like и reproducible dev setup.

Task-oriented version workflow строится вокруг корневого manifest:

- `task version:show` — обзор текущей продуктовой версии и release surfaces;
- `task version:set VERSION=...` — синхронизация только product-version surfaces;
- `task version:check` — валидация sync surfaces и validation-only surfaces;
- `task release:check` — canonical release preflight, начинающийся с version validation.

GUI-visible version и backend runtime metadata должны быть производными от синхронизированной продуктовой версии, а не независимыми локальными значениями.
