# Backend

Здесь размещён FastAPI backend для проекта `Аристотель`.

## Что уже есть

- приложение `FastAPI` в `app/main.py`;
- маршруты для `health`, `storage_roots`, `content_items`, `admin`, `ai`;
- типизированные Pydantic-схемы;
- SQLAlchemy-backed service layer для catalog, ingestion/admin, auth, reader и conversational core;
- pytest coverage для основных API и service flows.

На текущем этапе backend уже удерживает продуктовую границу:
- общий каталог и OPDS ищут только по metadata (`searchable_metadata_text`);
- canonical raw text книги не хранится как shared search corpus в основной БД;
- personal full-text search доступен только через `/api/v1/me/search/full-text` и user-scoped artifacts.

## Workflow через uv

Для backend используется `uv` как основной инструмент управления окружением и запуском.

Целевая версия Python для текущего этапа: `3.13`.

### Подготовка окружения

Из каталога `backend/`:

- `uv sync --dev`

### Запуск dev-сервера

- `uv run uvicorn app.main:app --reload`

### Запуск background worker

- `uv run python -m app.worker`

Для явного пакетного прогона накопившейся очереди с автоматическим завершением после idle:

- `uv run python -m app.worker --batch`

Для разовой обработки одной задачи из очереди:

- `uv run python -m app.worker --once`

## Логи и ротация

Backend и worker теперь пишут rotating logs в файловую систему.

- API/application log: `backend/logs/backend/backend.log`
- Uvicorn access log: `backend/logs/backend/access.log`
- Worker log: `backend/logs/worker/worker.log`

Ротация настраивается через переменные окружения:

- `KHOMELIB_LOG_DIR` — базовый каталог логов (по умолчанию `backend/logs`)
- `KHOMELIB_LOG_LEVEL` — уровень логирования (`INFO` по умолчанию)
- `KHOMELIB_LOG_MAX_BYTES` — размер файла до ротации
- `KHOMELIB_LOG_BACKUP_COUNT` — число backup-файлов

## Runtime readiness и correlation logging

Backend теперь различает **liveness** и **readiness** как разные operational signals.

- `GET /api/v1/health/live`
	- подтверждает, что процесс backend жив;
	- остаётся лёгким и не делает dependency fan-out.
- `GET /api/v1/health/ready`
	- проверяет baseline runtime dependencies для локального production-like режима;
	- в текущем slice считает обязательными:
		- PostgreSQL
		- Redis
	- при деградации возвращает `503 Service Unavailable` и machine-readable `checks`.

Пример смыслового контракта readiness:

- `status=ok` — backend готов обслуживать agreed baseline runtime
- `status=degraded` — хотя бы одна обязательная dependency недоступна
- `checks.database.status`
- `checks.redis.status`

Backend logging теперь также несёт lightweight correlation context:

- `request_id` — request-scoped identifier для HTTP flow;
- `job_id` — correlation identifier для scan-job / worker flow.

Для HTTP-запросов backend:

- принимает входящий заголовок `X-Request-ID`, если он уже задан upstream;
- иначе генерирует новый request id самостоятельно;
- отражает итоговый `X-Request-ID` обратно в response headers.

В логи намеренно не добавляются request bodies, content excerpts, credentials и другие sensitive payloads: observability остаётся privacy-first.

## Аутентификация и сессии

В feature-срезе базовой аутентификации backend становится source of truth для пользователей,
ролей и revocable session cookie.

Поддерживаются следующие runtime-переменные окружения:

- `KHOMELIB_SESSION_COOKIE_NAME` — имя session cookie (по умолчанию `khomelib_session`)
- `KHOMELIB_SESSION_TTL_HOURS` — срок жизни server-side session в часах
- `KHOMELIB_SESSION_SECURE` — выставлять ли cookie-флаг `Secure`
- `KHOMELIB_SESSION_SAMESITE` — значение `SameSite` для cookie (`lax` по умолчанию)

### Admin auth fallback policy

Admin runtime теперь трактуется так:

- основной путь — product session с admin-пользователем;
- HTTP Basic остаётся только как **явно включённый fallback** для bootstrap/migration/operator recovery сценариев;
- если `KHOMELIB_ADMIN_PASSWORD` пустой, backend не считает Basic fallback активным и требует normal admin session.

Практическая рекомендация:

- для обычной локальной работы с уже инициализированными пользователями предпочитать session-backed admin access;
- Basic fallback держать только для controlled operator scenarios, а не как постоянный ежедневный путь.

## Conversational core API

Primary chat surface реализован в `app/api/routes/ai.py`:

- `POST /api/v1/ai/chat` — session-auth companion chat; `user_id` всегда берётся из `khomelib_session`, а не из body.
- `GET /api/v1/ai/conversations` — bounded list текущего пользователя.
- `GET /api/v1/ai/conversations/{conversation_id}` — один thread с turns.
- `DELETE /api/v1/ai/conversations/{conversation_id}` — удаление thread владельца.

Ответ `/ai/chat` возвращает:

- `conversation_id`;
- `assistant_response`;
- `sources`;
- `suggested_actions` для reader/catalog handoff;
- `retrieval_trace` для observability/cost/debug.

Legacy routes `/api/v1/ai/chat/library` и `/api/v1/ai/chat/content-items/{content_item_id}` сохранены для совместимости и простых smoke-сценариев, но новая frontend chat surface использует primary conversational route.

Conversation history хранится в PostgreSQL (`conversations`, `conversation_turns`, PostgreSQL-only `conversation_turn_embeddings`), а не в JSONL. Подробный публичный контракт: `docs/api.md`, схема хранения: `docs/database.md`.

Admin eval surface:

- `POST /api/v1/admin/eval/conversational`
- frontend page: `/admin/eval`

Endpoint запускает небольшой golden eval dataset синхронно через текущий LLM judge/provider. Для offline smoke подходит `KHOMELIB_AI_CHAT_PROVIDER=template`; для quality-сценариев используйте `openrouter`/`ollama` с явно настроенной моделью.

## Cloud AI через OpenRouter

Ollama больше не является единственным runtime-путём для grounded AI-ответов. Backend теперь умеет использовать OpenRouter-совместимый cloud chat provider и optional rerank для retrieval.

Новые runtime-переменные окружения:

- `KHOMELIB_AI_CHAT_PROVIDER` — `template | ollama | openrouter`
- `KHOMELIB_AI_CHAT_MODEL` — например `deepseek/deepseek-v4-flash`
- `KHOMELIB_AI_CHAT_TEMPERATURE` — температура user-facing chat generation
- `KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS` — верхняя граница длины ответа
- `KHOMELIB_AI_CHAT_REASONING_EFFORT` — `none|minimal|low|medium|high|xhigh`
- `KHOMELIB_AI_CHAT_REASONING_MAX_TOKENS` — soft budget reasoning tokens для OpenRouter reasoning-enabled моделей
- `KHOMELIB_OPENROUTER_BASE_URL` — base URL OpenRouter-compatible API (`https://openrouter.ai/api/v1` по умолчанию)
- `KHOMELIB_OPENROUTER_API_KEY` — ключ доступа к OpenRouter
- `KHOMELIB_OPENROUTER_SITE_URL` — optional `HTTP-Referer` header для app attribution
- `KHOMELIB_OPENROUTER_SITE_NAME` — optional `X-OpenRouter-Title` header для app attribution

Рекомендуемый стартовый профиль для проекта:

- `KHOMELIB_AI_CHAT_PROVIDER=openrouter`
- `KHOMELIB_AI_CHAT_MODEL=deepseek/deepseek-v4-flash`
- `KHOMELIB_AI_CHAT_REASONING_EFFORT=low`

Для улучшения retrieval перед grounded answer можно отдельно включить rerank:

- `KHOMELIB_SEMANTIC_RERANK_PROVIDER` — `none | openrouter`
- `KHOMELIB_SEMANTIC_RERANK_MODEL` — по умолчанию `cohere/rerank-4-fast`
- `KHOMELIB_SEMANTIC_RERANK_TIMEOUT_SECONDS` — timeout rerank-запроса
- `KHOMELIB_SEMANTIC_RERANK_MAX_DOCUMENTS` — размер окна кандидатов для rerank

Рекомендуемый старт для RAG:

- `KHOMELIB_SEMANTIC_RERANK_PROVIDER=openrouter`
- `KHOMELIB_SEMANTIC_RERANK_MODEL=cohere/rerank-4-fast`

## Download export conversion

Backend теперь умеет поверх original download path публиковать conversion-aware export offers для поддерживаемых text-first форматов.

Новые runtime-переменные окружения:

- `KHOMELIB_EXPORT_CACHE_DIR` — корень shared runtime cache для generated export artifacts (по умолчанию `data/runtime/exports`)
- `KHOMELIB_EXPORT_CONVERTER_COMMAND` — команда или абсолютный путь к `ebook-convert`
- `KHOMELIB_EXPORT_CONVERSION_TIMEOUT_SECONDS` — верхняя граница синхронной конвертации в секундах

Текущий MVP matrix:

- `fb2 -> epub`
- `fb2 -> azw3`
- `txt -> epub`
- `epub -> azw3`

Container-ready режим не требует обязательного Calibre по умолчанию: `backend/Dockerfile` поддерживает `--build-arg INSTALL_CALIBRE=1`, если вы хотите baked-in `ebook-convert` внутри образа.

Если `ebook-convert` недоступен, original download остаётся рабочим, а export offers помечаются как недоступные без ложных обещаний в UI.

Для локальной разработки frontend обычно общается с backend auth через same-origin internal proxy,
поэтому браузеру не нужны отдельные Basic Auth credentials.

## Bounded admin/runtime contracts

Representative admin list endpoints в backend остаются bounded и не должны поощрять unbounded heavy reads.

Текущие bounds:

- стандартный pagination contract использует `limit <= 100`;
- `/api/v1/admin/scan-jobs` и `/api/v1/admin/ingest-events` работают через bounded pagination;
- `/api/v1/admin/users` также остаётся bounded (`default_limit=100`, max inherited from shared pagination contract).

Это означает, что operator tooling и UI должны использовать pagination/filters вместо ожидания «всех записей сразу».

### Запуск тестов

- `uv run pytest`
- `./.venv/Scripts/python.exe -m pytest tests`

### Запуск линтера

- slice `015` validated scope:
	- `./.venv/Scripts/python.exe -m ruff check app/api/routes/admin.py app/api/routes/content_items.py app/api/routes/storage_roots.py app/api/routes/auth.py app/api/routes/content_files.py app/api/routes/me.py app/api/routes/opds.py app/api/routes/search.py app/main.py app/schemas/common.py tests/test_versioning.py tests/test_admin_api.py tests/test_content_items_api.py tests/test_storage_roots_api.py`
- full repository snapshot:
	- `uv run ruff check .`

Полный `ruff check .` пока поднимает исторический хвост в несвязанных `app/models/**`, `app/services/**` и части `tests/**`; для baseline hardening slice важно, что agreed API/versioning scope above проходит чисто и задокументированно.

## Version workflow и runtime metadata

Каноническая продуктовая версия задаётся в корневом `version.json`, а backend runtime читает её через `app.core.version.get_product_version()`.

Из корня репозитория доступны команды:

- `task version:show`
- `task version:set VERSION=0.2.0`
- `task version:check`

Backend root endpoint `/` и health endpoints `/api/v1/health/live`, `/api/v1/health/ready` теперь возвращают поле `version`, чтобы оператор мог быстро сверить runtime metadata с release manifest.

### Применение миграций

- `uv run alembic upgrade head`

### Дамп и восстановление БД

Для операторских backup/recovery сценариев backend теперь поддерживает отдельный CLI.

- создать dump в runtime-каталог по умолчанию:
  - `uv run python -m app.db_admin dump`
- создать dump в явный файл:
  - `uv run python -m app.db_admin dump --output ..\data\runtime\db-backups\manual.dump`
- восстановить БД из dump-файла:
  - `uv run python -m app.db_admin restore ..\data\runtime\db-backups\manual.dump --force`

Упрощённые команды из корня репозитория:

- `task backend:db-dump`
- `task backend:db-restore FILE=backend\..\data\runtime\db-backups\manual.dump`

Поведение по backend database engine:

- PostgreSQL:
  - если локальные `pg_dump` / `pg_restore` доступны в `PATH`, backend использует их напрямую;
  - если локальных утилит нет, но база указывает на локальный project runtime (`127.0.0.1`, `localhost`, `postgres` или `khomelib-postgres`) и в `PATH` есть `podman` или `docker`, backend автоматически пробует выполнить `pg_dump` / `pg_restore` внутри контейнера `khomelib-postgres`, стримя dump через CLI без требования шарить host path внутрь контейнера;
  - для внешних PostgreSQL-хостов автоматический container fallback намеренно не включается, чтобы не получить dump «не той» БД по неявной магии;
- SQLite: используется встроенный `sqlite3` Python runtime, dump сохраняется как SQL script.

Restore — операция разрушающая текущее содержимое БД, поэтому CLI требует явный флаг `--force`.

### Создание новой миграции

- `uv run alembic revision -m "describe change"`

## Контейнерный dev-режим

Для локальной инфраструктуры подготовлен `infra/docker-compose.yml`.

Текущее назначение контейнерного режима:
- поднять `postgres` и `redis` рядом с backend;
- оставить `Qdrant` и `Ollama` опциональными через profiles;
- сохранить `uv`-workflow внутри backend-контейнера.

## Что уже проверено

На текущем этапе ожидаемый backend baseline:

- `uv sync --dev` создаёт окружение;
- используется `Python 3.13`;
- `uv run pytest` запускает полный backend test suite;
- targeted conversational checks живут в `tests/test_ai_api.py`, `tests/test_conversation_history.py`, `tests/test_eval_service.py`.

## Что добавлено для БД

- `SQLAlchemy 2` base и engine wiring;
- `Alembic` конфигурация;
- первая миграция для `storage_roots` и `content_items`;
- миграция `scan_jobs` для очереди сканирования;
- миграция `content_files` и `ingest_events` для физического слоя ingestion;
- миграция `content_texts` для metadata-plus-runtime текстового слоя;
- миграция `user_content_artifacts` для пользовательских личных копий reader-текста;
- стартовые ORM-модели для этих таблиц.

## Основные DB-backed surfaces

- `storage_roots` routes теперь работают через реальную `SQLAlchemy` session и service layer;
- `content_items` routes теперь читают реальные записи из БД для list/detail/files/text-status/read;
- `admin` routes теперь создают и читают реальные `scan_jobs` из БД;
- `ai` routes теперь строят retrieval-based ответы по реальным `content_items` и возвращают источники из каталога;
- `content_items` detail/files/read теперь используют реальные `content_files`;
- `admin` получил реальный список `ingest_events` для наблюдаемости ingestion pipeline;
- `admin/scan` теперь ставит `scan_job` в Redis-backed очередь и исполняется через background worker, сохраняя тот же admin-facing API;
- `admin/scan` теперь также извлекает базовые metadata из `fb2`, `epub`, `pdf` и `txt` на stdlib-based MVP-уровне;
- `admin/scan` теперь извлекает базовый текст из `fb2`, `epub`, `pdf` и `txt`, сохраняет только metadata в `content_texts` без канонического raw text в БД и пишет summary `ingest_file` ingest events;
- `scan_jobs.stats` теперь обновляются инкрементально по мере фоновой обработки;
- `content-items/{id}/text-status` теперь описывает reader readiness, `char_count`, `extraction_method` и runtime storage strategy без обещания, что raw text лежит в БД;
- `content-items/{id}/read` теперь требует пользовательскую сессию, materializes retained personal copy в `user_content_artifacts` + файловую личную область и поддерживает freshness-состояния `absent|ready|stale|error`;
- semantic layer MVP теперь работает на уровне `content_items`, использует metadata-aware embeddings on demand, `POST /search/semantic` и retrieval-backed `ai/chat/library` без persisted text-unit таблиц;
- `/api/v1/me/search/full-text` теперь ищет только по runtime-артефактам текущего пользователя и не использует hidden global-text fallback;
- `POST /admin/embeddings/backfill` сейчас сохранён как совместимый no-op endpoint и не запускает отдельный background indexing pipeline;
- embeddings provider теперь переключается через `KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER`: локальный `local-hash-v2` остаётся дефолтом, а `ollama` можно включить для более качественных векторов без изменения API-контракта;
- primary conversational route `/api/v1/ai/chat` теперь использует `ChatService`, DB-backed memory, hierarchical retrieval и возвращает `sources` / `suggested_actions` / `retrieval_trace`;
- `/api/v1/ai/conversations` хранит и читает server-authoritative conversation threads/turns из PostgreSQL;
- `/api/v1/admin/eval/conversational` запускает bounded golden eval smoke через текущий LLM judge/provider;
- добавлены API-тесты для create/list/update/stats/conflict сценариев;
- добавлены API-тесты для list/detail/text-status/read/404 сценариев `content_items`;
- добавлены API-тесты для enqueue/list/detail/filter/404 сценариев `admin/scan-jobs`;
- добавлены API-тесты для `ai/chat/library` и `ai/chat/content-items/{id}` сценариев с фильтрами, `session_id` и `404`;
- добавлены API-тесты для реальных `content_files`, `readerType/sourceFileId` и `admin/ingest-events`;
- добавлены API-тесты для базового scan discovery по файловой системе и обработки отсутствующего storage root;
- добавлены metadata extraction тесты для `fb2`, `epub` и `pdf` временных файлов;
- добавлены text extraction тесты для `fb2`, `epub` и `txt`, включая metadata-only `content_texts`, personal-copy flow и API `text-status`;
- тестовая БД в `pytest` поднимается через SQLite override.

## Что уже проверено дополнительно

- `uv run pytest` проходит после добавления ORM/Alembic слоя;
- `./.venv/Scripts/python.exe -m ruff check app/api/routes/admin.py app/api/routes/content_items.py app/api/routes/storage_roots.py app/api/routes/auth.py app/api/routes/content_files.py app/api/routes/me.py app/api/routes/opds.py app/api/routes/search.py app/main.py app/schemas/common.py tests/test_versioning.py tests/test_admin_api.py tests/test_content_items_api.py tests/test_storage_roots_api.py` проходит без замечаний для agreed scope baseline/API-hardening slice;
- `uv run ruff check .` пока остаётся follow-up cleanup из-за исторических style issues вне scope `015`.
- `task version:show` и `task version:check` проходят из корня репозитория и валидируют backend runtime metadata как часть release surface.

## Ограничения текущего skeleton

- scan runner уже вынесен в background worker, но пока остаётся coarse-grained job без разбиения на finer-grained stages;
- pipeline покрывает discovery/classification, metadata extraction, semantic MVP с metadata-aware локальными embeddings и optional `Ollama` provider, но ещё без retry orchestration и richer job graph;
- базовый OPDS-каталог теперь доступен через `/opds/v1`, включая root feed, recent, search и acquisition redirect для внешних читалок.
