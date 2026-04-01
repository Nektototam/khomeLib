# Backend

Здесь размещён стартовый FastAPI skeleton для `khomeLib`.

## Что уже есть

- приложение `FastAPI` в `app/main.py`;
- маршруты для `health`, `storage_roots`, `content_items`, `admin`, `ai`;
- типизированные Pydantic-схемы;
- demo service layer для проверки API surface;
- базовый smoke-тест.

## Workflow через uv

Для backend используется `uv` как основной инструмент управления окружением и запуском.

Целевая версия Python для текущего этапа: `3.13`.

### Подготовка окружения

Из каталога `backend/`:

- `uv sync --dev`

### Запуск dev-сервера

- `uv run uvicorn app.main:app --reload`

### Запуск тестов

- `uv run pytest`

### Запуск линтера

- `uv run ruff check .`

### Применение миграций

- `uv run alembic upgrade head`

### Создание новой миграции

- `uv run alembic revision -m "describe change"`

## Контейнерный dev-режим

Для локальной инфраструктуры подготовлен `infra/docker-compose.yml`.

Текущее назначение контейнерного режима:
- поднять `postgres` и `redis` рядом с backend;
- оставить `Qdrant` и `Ollama` опциональными через profiles;
- сохранить `uv`-workflow внутри backend-контейнера.

## Что уже проверено

На текущем этапе подтверждено, что:

- `uv sync --dev` успешно создаёт окружение;
- используется `Python 3.13`;
- `uv run pytest` проходит успешно для smoke-тестов backend skeleton.

## Что добавлено для БД

- `SQLAlchemy 2` base и engine wiring;
- `Alembic` конфигурация;
- первая миграция для `storage_roots` и `content_items`;
- миграция `scan_jobs` для очереди сканирования;
- миграция `content_files` и `ingest_events` для физического слоя ingestion;
- миграция `content_texts` и `text_chunks` для хранения извлечённого текста и retrieval-чанков;
- стартовые ORM-модели для этих таблиц.

## Что уже переведено с demo на БД

- `storage_roots` routes теперь работают через реальную `SQLAlchemy` session и service layer;
- `content_items` routes теперь читают реальные записи из БД для list/detail/files/text-status/read;
- `admin` routes теперь создают и читают реальные `scan_jobs` из БД;
- `ai` routes теперь строят retrieval-based ответы по реальным `content_items` и возвращают источники из каталога;
- `content_items` detail/files/read теперь используют реальные `content_files`;
- `admin` получил реальный список `ingest_events` для наблюдаемости ingestion pipeline;
- `admin/scan` теперь выполняет базовый synchronous discovery runner и создаёт `content_items`, `content_files` и `ingest_events` для поддерживаемых файлов;
- `admin/scan` теперь также извлекает базовые metadata из `fb2`, `epub`, `pdf` и `txt` на stdlib-based MVP-уровне;
- `admin/scan` теперь извлекает базовый текст из `fb2`, `epub`, `pdf` и `txt`, сохраняет `content_texts`/`text_chunks` и пишет `text_extract` ingest events;
- `content-items/{id}/text-status` теперь использует реальные `text_chunks` для `chunk_count` и статуса embedding preparation;
- добавлены API-тесты для create/list/update/stats/conflict сценариев;
- добавлены API-тесты для list/detail/text-status/read/404 сценариев `content_items`;
- добавлены API-тесты для enqueue/list/detail/filter/404 сценариев `admin/scan-jobs`;
- добавлены API-тесты для `ai/chat/library` и `ai/chat/content-items/{id}` сценариев с фильтрами, `session_id` и `404`;
- добавлены API-тесты для реальных `content_files`, `readerType/sourceFileId` и `admin/ingest-events`;
- добавлены API-тесты для базового scan discovery по файловой системе и обработки отсутствующего storage root;
- добавлены metadata extraction тесты для `fb2`, `epub` и `pdf` временных файлов;
- добавлены text extraction тесты для `fb2`, `epub` и `txt`, включая persisted `content_texts`, `text_chunks` и API `text-status`;
- тестовая БД в `pytest` поднимается через SQLite override.

## Что уже проверено дополнительно

- `uv run pytest` проходит после добавления ORM/Alembic слоя;
- `uv run ruff check .` проходит без замечаний.

## Ограничения текущего skeleton

- нет worker orchestration и background execution для scan/ingest;
- scan runner покрывает discovery/classification, metadata extraction и базовое text extraction, но ещё без embeddings и отдельного background worker;
- нет OPDS-реализации.

Следующий шаг после этого skeleton — подключить модели, миграции и настоящий storage-root scan flow.
