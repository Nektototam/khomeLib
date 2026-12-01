# Infra

> **Operator guides:** install, backup, troubleshooting — [docs/operator/](../docs/operator/).  
> **Этот файл** — compose-specific детали, pinned images и infra-only заметки (export conversion, health semantics).

Здесь хранятся локальные инфраструктурные артефакты для разработки.

## Что уже есть

- `docker-compose.yml` для dev-стека;
- PostgreSQL с `pgvector` (`pgvector/pgvector:pg18`);
- Redis (`redis:7.4-alpine`);
- backend service на базе `uv` и `Python 3.13`;
- worker service на базе того же backend image;
- опциональные сервисы `Qdrant` (`qdrant/qdrant:v1.16.3`) и `Ollama` (`ollama/ollama:0.19.0`) через compose profiles.

## Состав dev-стека

### Базовые сервисы
- `backend`
- `worker`
- `postgres`
- `redis`

### Опциональные сервисы
- `qdrant` — профиль `vector`
- `ollama` — профиль `ai`

## Примечания по dev-режиму

- backend монтирует локальный каталог `../backend` внутрь контейнера;
- worker использует тот же исходный код backend и слушает Redis queue;
- для сохранения контейнерного виртуального окружения используется отдельный volume `/app/.venv`;
- переменные compose берутся из корневого `.env`;
- backend и worker внутри compose подключаются к `postgres` и `redis` по именам сервисов.
- политика infra — использовать pinned image versions и обновлять их сознательно, без `latest`.

## Runtime health и operator expectations

Для compose/dev-runtime полезно различать два health-сигнала backend:

- liveness: процесс backend жив;
- readiness: backend действительно готов к baseline runtime и может достучаться до обязательных зависимостей.

В текущем runtime slice readiness зависит от:

- PostgreSQL
- Redis

Если один из этих сервисов не готов, `/api/v1/health/ready` должен возвращать degraded/not-ready semantics, даже если сам FastAPI процесс уже поднялся.

Практический вывод для локального стека:

- сначала поднимать `postgres` и `redis`;
- только после этого считать backend/worker runtime operationally ready;
- при triage смотреть не только на контейнерный process-up, но и на readiness response и backend/worker logs.

Backend также отражает `X-Request-ID` в response headers и пишет correlation-aware logs с `request_id` / `job_id`, поэтому при диагностике admin/worker flows полезно держать эти идентификаторы в одном operator trail.

## Export conversion runtime

Reader export conversion использует локальный `ebook-convert` (`calibre`).

Базовый `backend` image по умолчанию остаётся лёгким и не тащит Calibre автоматически. Для containerized export-flow доступны два практических варианта:

1. собрать backend image с `--build-arg INSTALL_CALIBRE=1`;
2. использовать host/container runtime, где `KHOMELIB_EXPORT_CONVERTER_COMMAND` уже указывает на доступный `ebook-convert`.

Новые backend env vars для этого slice:

- `KHOMELIB_EXPORT_CACHE_DIR`
- `KHOMELIB_EXPORT_CONVERTER_COMMAND`
- `KHOMELIB_EXPORT_CONVERSION_TIMEOUT_SECONDS`

Generated artifacts складываются в shared runtime cache под `data/runtime/exports`, поэтому volume/persistence для `data/runtime` остаётся важной частью dev-стека и для export reuse.

## Как запускать

Отладочный стек описан ниже. Рабочая копия для целевого хоста живёт в [`setup/`](../setup/) и ставится по [docs/operator/setup.md](../docs/operator/setup.md): `task setup:up`, обновление — `task setup:update`.

Минимальный стек для async scan теперь выглядит так:

- `podman compose up -d postgres redis backend worker`

Опциональные профили:

- vector layer: `podman compose --profile vector up -d qdrant`
- local LLM runtime: `podman compose --profile ai up -d ollama`

Следующие логичные шаги:
- retry/backoff и dedupe policy для worker jobs;
- init-процедуры для создания расширений и подготовительных данных;
- отдельные очереди для тяжёлых post-scan stages.
