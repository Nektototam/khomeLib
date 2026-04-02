# khomeLib

Мета-проект для разработки локального AI-ориентированного книжного сервера поверх NAS-библиотеки в стиле Flibusta и других подключаемых каталогов с книгами и документами.

## Зачем этот репозиторий

Этот репозиторий фиксирует отправную точку проекта:
- продуктовую идею;
- границы MVP;
- архитектуру;
- технические решения;
- дорожную карту реализации;
- каркас каталогов для дальнейшей разработки.

## Целевой результат

Собрать локальный сервер, который:
- индексирует библиотеку книг и документов, размещённых на NAS и в других подключаемых каталогах;
- предоставляет современный веб-интерфейс для поиска и чтения;
- поддерживает OPDS-доступ для внешних читалок;
- добавляет AI-возможности: семантический поиск, чат по библиотеке и чат по отдельной книге.

## Принцип хранения

Система должна работать не только с NAS, но и с несколькими источниками данных одновременно. Базовая модель хранения — это список подключаемых `storage roots`, например:
- NAS share;
- локальная папка на хосте сервера;
- внешний диск;
- отдельный каталог с документами вне основной книжной библиотеки.

Каждый такой источник индексируется единообразно, но сохраняет информацию о своём типе и физическом расположении.

## Предлагаемый стек

- Backend: Python 3.13 + FastAPI
- Database: PostgreSQL
- Background jobs: Redis + worker
- Vector search: pgvector или Qdrant
- Frontend: Next.js
- Local LLM runtime: Ollama
- Deployment: контейнеры

## Структура репозитория

- `docs/` — vision, MVP, архитектура, roadmap, ADR, схема БД, API-контракт и ingestion pipeline
- `specs/` — SDD-спецификации продуктовых и платформенных vertical slices
- `backend/` — будущий API и ingestion layer
- `frontend/` — будущий web UI
- `worker/` — фоновые задачи индексации и AI pipeline
- `infra/` — deployment и инфраструктурные артефакты
- `scripts/` — служебные скрипты
- `data/` — локальные runtime-данные и заглушки

## Процесс разработки

Дальше проект ведётся в режиме **Spec Kit / SDD (Specification-Driven Development)** для всех крупных инкрементов.

Это означает:
- проект инициализирован официальным GitHub Spec Kit;
- конституция проекта хранится в `.specify/memory/constitution.md`;
- новые эпики и крупные vertical slices сначала фиксируются в `specs/` в формате Spec Kit;
- сначала согласуются user stories, requirements и success criteria;
- затем строятся plan/tasks и только после этого идёт реализация.

Стартовые спецификации уже заведены:
- `specs/001-admin-ingestion-mvp/spec.md`
- `specs/002-catalog-frontend-mvp/spec.md`
- `specs/003-reader-mvp/spec.md`

Рабочий entrypoint Spec Kit в этом репозитории — `specify` через `uvx`, а в Copilot доступны slash-команды семейства `/speckit.*`, добавленные при инициализации.

## Ближайшие шаги

1. Зафиксировать и принять `constitution` проекта.
2. Запустить следующий официальный шаг по `specs/002-catalog-frontend-mvp`: clarification/plan/tasks.
3. После frontend slice продолжить `specs/003-reader-mvp`.
4. Затем вернуться к `specs/001-admin-ingestion-mvp` для admin UI и background worker migration.
5. После этого открыть следующий Spec Kit feature для embeddings / semantic search.

## Статус

Сейчас это documentation-first проект с уже созданным backend skeleton на FastAPI, локальной dev-конфигурацией сервисов и стартовым ORM/Alembic слоем. Backend синхронизирован через `uv`, использует Python `3.13`, проходит тесты и чистый `ruff check`, а `storage_roots`, `content_items`, `admin/scan-jobs`, `admin/ingest-events` и `ai` уже переведены на реальные SQLAlchemy-backed handlers с поддержкой физических `content_files`; `admin/scan` выполняет базовый synchronous runner, извлекает начальные metadata и сохраняет базовый текст в `content_texts`/`text_chunks`.

## Локальный запуск: контейнеры + локальный код

Рекомендуемый dev-режим на текущем этапе — **гибридный**:

- `postgres` и `redis` запускаются контейнерами;
- `backend` запускается локально из `backend/`;
- `worker` запускается локально из `backend/` или контейнером из `infra/`;
- `frontend` запускается локально из `frontend/`.

Это даёт быстрый цикл разработки UI/API без потери нормальной инфраструктуры.

### 1. Поднять инфраструктуру

Из `infra/`:

- `podman compose up -d postgres redis`

Если нужен полный async ingestion-контур в контейнерах:

- `podman compose up -d postgres redis backend worker`

Ожидаемые локальные порты:

- PostgreSQL: `127.0.0.1:5432`
- Redis: `127.0.0.1:6379`

### 2. Применить миграции backend

Из `backend/`:

- `uv run alembic upgrade head`

### 3. Запустить backend

Из `backend/`:

- `uv run uvicorn app.main:app --reload`

Ожидаемый API base URL:

- `http://127.0.0.1:8000/api/v1`

### 3a. Запустить worker

Из `backend/`:

- `uv run python -m app.worker`

### 4. Запустить frontend

Из `frontend/`:

- `npm install`
- `npm run dev`

Ожидаемый UI URL:

- `http://127.0.0.1:3000`

По умолчанию frontend использует:

- `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1`

### 5. Если каталог пуст

Пустой frontend обычно означает не проблему в Next.js, а отсутствие данных в Postgres.

Минимальная рабочая последовательность такая:

1. создать `storage_root` через API;
2. указать реальную локальную папку с файлами (`fb2`, `txt`, `pdf`, `epub`);
3. запустить `POST /api/v1/admin/scan`;
4. после этого открыть каталог в браузере повторно.

Ниже — минимальный пример для Windows PowerShell.

Сначала создать `storage_root`:

- `Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/storage-roots -Method Post -ContentType 'application/json' -Body (@{ name = 'Local Smoke Library'; source_type = 'documents'; root_path = 'D:\khomeLib\data\smoke-library'; scan_mode = 'manual'; trust_level = 'normal'; priority = 100 } | ConvertTo-Json)`

Ожидаемый результат — JSON с `id` созданного источника.

Затем запустить scan, подставив этот `id`:

- `Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/admin/scan -Method Post -ContentType 'application/json' -Body (@{ storage_root_ids = @('<STORAGE_ROOT_ID>'); mode = 'full' } | ConvertTo-Json)`

Если scan завершился успешно, каталог можно проверить так:

- `Invoke-RestMethod -Uri http://127.0.0.1:8000/api/v1/content-items`

Для быстрого smoke-сценария можно использовать уже созданную в репозитории папку:

- `D:\khomeLib\data\smoke-library`

В ней уже лежат простые sample-файлы, подходящие для первого ingest-прогона.

### 6. Что именно работает контейнерами

На текущем этапе контейнеры нужны прежде всего как инфраструктурная подложка:

- `postgres`
- `redis`
- опционально позже: `qdrant`, `ollama`

Сам `backend` можно запускать либо локально, либо контейнером, но для активной разработки удобнее локальный процесс поверх контейнеризированной инфраструктуры.
