# Справочник конфигурации

Operator-справочник переменных окружения с префиксом `KHOMELIB_`.

**Источник правды:** `backend/app/core/config.py` и `.env.example` в корне репозитория.

## Содержание

- [Как читать этот справочник](#как-читать-этот-справочник)
- [Application и API](#application-и-api)
- [Database и Redis](#database-и-redis)
- [Scan queue и worker](#scan-queue-и-worker)
- [Session и auth](#session-и-auth)
- [AI chat](#ai-chat)
- [Semantic / embeddings / vector](#semantic--embeddings--vector)
- [External providers](#external-providers)
- [Интеграция с Pasparto (LLM & TTS Usage Telemetry)](#интеграция-с-pasparto-llm--tts-usage-telemetry)
- [TTS Audio Reader (Google Cloud Chirp 3: HD)](#tts-audio-reader-google-cloud-chirp-3-hd)
- [Runtime paths и export](#runtime-paths-и-export)
- [Logging](#logging)

---

## Как читать этот справочник

1. Скопируйте `.env.example` → `.env` в **корне репозитория**. Для рабочей копии на целевом хосте используйте отдельный `setup/.env`: [setup.md](setup.md).
2. Backend, worker и `infra/docker-compose.yml` читают корневой `.env`. Рабочая копия читает `setup/.env`.
3. После изменения `.env` перезапустите backend (и worker при необходимости).
4. Колонка **Обяз.** — нужна ли переменная для типичного dev/prod; пустое значение часто означает «выключено» или default.

Профили AI (готовые комбинации): [ai-providers.md](ai-providers.md).

---

## Application и API

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_APP_NAME` | `Аристотель API` | нет | Имя приложения в runtime |
| `KHOMELIB_ENV` | `development` | нет | Окружение (`development`, …) |
| `KHOMELIB_DEBUG` | `false` | нет | Debug-режим FastAPI |
| `KHOMELIB_API_PREFIX` | `/api/v1` | нет | Префикс REST API (validation surface) |

---

## Database и Redis

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_DATABASE_URL` | `postgresql+psycopg://khomelib:change-me@127.0.0.1:5432/khomelib` | **да** (prod) | SQLAlchemy URL PostgreSQL |
| `KHOMELIB_DATABASE_CONNECT_TIMEOUT_SECONDS` | `2` | нет | Таймаут подключения к БД |
| `KHOMELIB_DATABASE_STATEMENT_TIMEOUT_MS` | `3000` | нет | Statement timeout для обычных запросов |
| `KHOMELIB_SCAN_DATABASE_STATEMENT_TIMEOUT_MS` | `30000` | нет | Statement timeout для scan/ingest |
| `KHOMELIB_REDIS_URL` | `redis://localhost:6379/0` | **да** (scan) | Redis: scan queue, runtime state |
| `KHOMELIB_REDIS_SOCKET_CONNECT_TIMEOUT_SECONDS` | `1.0` | нет | Connect timeout Redis |
| `KHOMELIB_REDIS_SOCKET_TIMEOUT_SECONDS` | `1.0` | нет | Socket timeout Redis |

Readiness backend (`GET /api/v1/health/ready`) проверяет доступность PostgreSQL и Redis.

---

## Scan queue и worker

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_SCAN_QUEUE_NAME` | `khomelib:scan-jobs` | нет | Имя Redis-очереди scan jobs |
| `KHOMELIB_EMBEDDING_QUEUE_NAME` | `khomelib:embedding-jobs` | нет | Очередь embedding jobs (future stage) |
| `KHOMELIB_WORKER_POLL_TIMEOUT_SECONDS` | `5` | нет | Poll interval worker |
| `KHOMELIB_SCAN_JOB_INITIAL_PROGRESS_GRACE_SECONDS` | `120` | нет | Grace до первого progress update |
| `KHOMELIB_SCAN_JOB_STALE_AFTER_SECONDS` | `600` | нет | Job считается stale |
| `KHOMELIB_SCAN_JOB_QUEUE_ORPHAN_GRACE_SECONDS` | `30` | нет | Grace для orphan jobs в очереди |
| `KHOMELIB_SCAN_JOB_CONTROL_ACK_GRACE_SECONDS` | `60` | нет | Grace для pause/cancel ack |

**См.:** [storage-roots-and-scan.md](storage-roots-and-scan.md)

---

## Session и auth

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_SESSION_COOKIE_NAME` | `khomelib_session` | нет | Имя HTTP-only session cookie |
| `KHOMELIB_SESSION_TTL_HOURS` | `720` (30 дней) | нет | TTL сессии |
| `KHOMELIB_SESSION_SECURE` | `false` | да (HTTPS prod) | Cookie `Secure` flag |
| `KHOMELIB_SESSION_SAMESITE` | `lax` | нет | `lax` / `strict` / `none` |
| `KHOMELIB_ADMIN_USERNAME` | `admin` | нет | Basic auth username (fallback) |
| `KHOMELIB_ADMIN_PASSWORD` | *(пусто)* | нет | Basic auth password; **пусто = Basic выключен** |
| `KHOMELIB_ALLOW_ANONYMOUS_DOWNLOADS` | `false` | нет | Разрешить анонимное скачивание файлов |
| `KHOMELIB_ALLOW_ANONYMOUS_OPDS` | `false` | нет | Разрешить анонимный доступ к `/opds/v1` (по умолчанию требуются cookie или HTTP Basic Auth) |

**Модель MVP:** session auth для пользователей; первый зарегистрированный user = admin. HTTP Basic — только bootstrap/recovery, если явно задан `KHOMELIB_ADMIN_PASSWORD`.

---

## AI chat

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_AI_CHAT_PROVIDER` | `template` | нет | `template` \| `gemini` \| `openai_compatible` |
| `KHOMELIB_AI_CHAT_MODEL` | `gemini-3.5-flash-lite` | нет | Базовая модель чата у провайдера |
| `KHOMELIB_AI_CHAT_MODEL_FAST` | *(пусто)* | нет | Модель для planning и простых ходов (по умолчанию `AI_CHAT_MODEL`) |
| `KHOMELIB_AI_CHAT_MODEL_STRONG` | *(пусто)* | нет | Модель для глубокого кросс-книжного синтеза и judge |
| `KHOMELIB_AI_CHAT_TEMPERATURE` | `0.2` | нет | Temperature (0.0–2.0) |
| `KHOMELIB_AI_CHAT_MAX_OUTPUT_TOKENS` | `2048` | нет | Лимит output tokens |
| `KHOMELIB_AI_CHAT_CONTEXT_BUDGET_CHARS` | `32000` | нет | Бюджет символов для контекста в промпте (≥ 1000) |
| `KHOMELIB_AI_CHAT_REASONING_EFFORT` | `low` | нет | `none`…`xhigh` (thinking / reasoning models) |
| `KHOMELIB_AI_CHAT_REASONING_MAX_TOKENS` | `0` | нет | Budget reasoning tokens (`0` = по `REASONING_EFFORT`) |
| `KHOMELIB_AI_CHAT_TIMEOUT_SECONDS` | `120` | нет | Таймаут chat request |

**См.:** [ai-providers.md](ai-providers.md)

---

## Semantic / embeddings / vector

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER` | `local-hash` | нет | `local-hash` (dev) \| `ollama` \| `nekto` |
| `KHOMELIB_SEMANTIC_EMBEDDING_MODEL` | `local-hash-v2` | нет | Модель embeddings |
| `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` | `64` | нет | **Фиксировано** revision `20260404_0007`; менять только с миграцией pgvector |
| `KHOMELIB_SEMANTIC_EMBEDDING_TIMEOUT_SECONDS` | `15` | нет | Таймаут embedding request |
| `KHOMELIB_CONVERSATION_CACHE_TTL_MINUTES` | `45` | нет | TTL transient on-demand chunks в диалоге |
| `KHOMELIB_VECTOR_BACKEND` | `pgvector` | нет | `pgvector` \| `python` \| `json` (`json` → `python`) |
| `KHOMELIB_SEMANTIC_RERANK_PROVIDER` | `none` | нет | `none` \| `openrouter` |
| `KHOMELIB_SEMANTIC_RERANK_MODEL` | `cohere/rerank-4-fast` | нет | Модель rerank (если provider ≠ none) |
| `KHOMELIB_SEMANTIC_RERANK_TIMEOUT_SECONDS` | `15` | нет | Таймаут rerank |
| `KHOMELIB_SEMANTIC_RERANK_MAX_DOCUMENTS` | `20` | нет | Max docs для rerank (≥ 2) |

`local-hash` — быстрый lexical hash, **не** полноценные semantic embeddings; подходит для dev/smoke.

---

## External providers

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_GEMINI_API_KEY` | *(пусто)* | при `gemini` | API key для прямого Gemini API (secret) |
| `KHOMELIB_GEMINI_BASE_URL` | *(пусто)* | нет | Опциональный override base URL для Gemini SDK |
| `KHOMELIB_OPENAI_COMPATIBLE_BASE_URL` | *(пусто)* | при `openai_compatible` | Base URL OpenAI-совместимого endpoint |
| `KHOMELIB_OPENAI_COMPATIBLE_API_KEY` | *(пусто)* | опц. | API key для OpenAI-совместимого endpoint |
| `KHOMELIB_OLLAMA_BASE_URL` | `http://localhost:11434` | при `ollama` embeddings | Base URL Ollama API (embeddings) |
| `KHOMELIB_OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | нет | OpenRouter API base (rerank) |
| `KHOMELIB_OPENROUTER_API_KEY` | *(пусто)* | при `openrouter` rerank | API key (secret) |
| `KHOMELIB_OPENROUTER_SITE_URL` | *(пусто)* | рекоменд. | Referer для OpenRouter dashboard |
| `KHOMELIB_OPENROUTER_SITE_NAME` | *(пусто)* | рекоменд. | Имя приложения для OpenRouter |
| `KHOMELIB_NEKTO_AI_BASE_URL` | *(пусто)* | при `nekto` embeddings | Base URL nekto-ai embeddings |
| `KHOMELIB_NEKTO_AI_API_KEY` | *(пусто)* | при `nekto` embeddings | API key nekto-ai (secret) |

---

## Интеграция с Pasparto (LLM & TTS Usage Telemetry)

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_PASPARTO_BASE_URL` | *(пусто)* | нет | Базовый URL backend Pasparto (для `POST /api/v1/ai-usage/ingest`) |
| `KHOMELIB_PASPARTO_API_KEY` | *(пусто)* | нет | Статический ключ `X-API-Key` (**совпадает с `SERVICE_API_KEY` в Pasparto**) |

- Fail-soft репортер `backend/app/services/llm_usage_reporter.py` (`app_name = "aristotle"`, `timeout = 3.0s`).
- Вызывается из `conversational/llm_client.py` (non-stream + stream, включая `stream_options={"include_usage": true}` для OpenAI-compatible), `services/ai.py` (`legacy_chat`) и `services/tts/tts_service.py` (`tts_chapter_synthesis`, с `cost_is_authoritative=true` для free-tier `0.0`).
- Видимость статуса: поле `ai_usage_reporting_enabled` на `/api/v1/health/live` и `/api/v1/health/ready`.

---

## TTS Audio Reader (Google Cloud Chirp 3: HD)

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_TTS_ENABLED` | `false` | нет | Включает озвучивание глав в читалке |
| `KHOMELIB_GOOGLE_TTS_API_KEY` | *(пусто)* | при TTS | Ключ Google Cloud TTS (fallback — `GOOGLE_TTS_API_KEY`) |
| `KHOMELIB_TTS_CACHE_DIR` | `data/runtime/tts` | нет | Локальный кэш `.m4a` + `sync.json` |
| `KHOMELIB_TTS_MONTHLY_CHAR_LIMIT` | `950000` | нет | Месячный порог символов free-tier с диалогом подтверждения |
| `KHOMELIB_TTS_VOICES_CACHE_TTL_SECONDS` | `86400` | нет | TTL кэша списка голосов `/v1/voices` |
| `KHOMELIB_TTS_FFMPEG_COMMAND` | `ffmpeg` | нет | Путь/команда `ffmpeg` для склейки аудио |

---

## Runtime paths и export

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_RUNTIME_DATA_DIR` | `data/runtime` | нет | Runtime cache, conversation caches, … |
| `KHOMELIB_DATABASE_BACKUP_DIR` | `data/runtime/db-backups` | нет | Каталог DB dumps |
| `KHOMELIB_EXPORT_CACHE_DIR` | `data/runtime/exports` | нет | Кэш export conversion |
| `KHOMELIB_EXPORT_CONVERTER_COMMAND` | `ebook-convert` | нет | Calibre CLI для reader export |
| `KHOMELIB_EXPORT_CONVERSION_TIMEOUT_SECONDS` | `15` | нет | Таймаут conversion |

Относительные пути резолвятся от корня репозитория (см. `resolved_*` properties в `config.py`).

**См.:** [infra/README.md](../../infra/README.md), [backup-and-upgrade.md](backup-and-upgrade.md)

---

## Logging

| Переменная | Default | Обяз. | Описание |
|------------|---------|-------|----------|
| `KHOMELIB_LOG_DIR` | `logs` | нет | Базовый каталог логов (от `backend/`) |
| `KHOMELIB_LOG_LEVEL` | `INFO` | нет | `DEBUG`…`CRITICAL` |
| `KHOMELIB_LOG_MAX_BYTES` | `5242880` (5 MiB) | нет | Rotating log max size |
| `KHOMELIB_LOG_BACKUP_COUNT` | `5` | нет | Число rotated backup files |

Типичные файлы:

- `backend/logs/backend/backend.log`
- `backend/logs/backend/access.log`
- `backend/logs/worker/worker.log`

Backend добавляет `X-Request-ID` в response headers; логи содержат `request_id` / `job_id` для correlation.

**См.:** [troubleshooting.md](troubleshooting.md), spec [017-backend-runtime-hardening](../../specs/017-backend-runtime-hardening/spec.md)

---

## Frontend (не KHOMELIB_, но связано)

Frontend читает `.env.local` / build-time vars отдельно:

| Переменная | Default (dev) | Описание |
|------------|---------------|----------|
| `NEXT_PUBLIC_API_BASE_URL` | `http://127.0.0.1:8000/api/v1` | Backend API для browser/proxy |
| `API_BASE_URL` | *(пусто)* | Server-side API base URL для Next.js (в Compose: `http://backend:8000/api/v1`) |
| `KHOMELIB_BUILD_ID` | *(пусто)* | Идентификатор сборки в UI-версии (подставляется `deploy-prebuilt.sh`) |

---

## Связанные документы

- [ai-providers.md](ai-providers.md) — готовые профили
- [install.md](install.md) — первый запуск
- [index.md](../index.md) — карта документации
