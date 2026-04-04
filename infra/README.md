# Infra

Здесь хранятся локальные инфраструктурные артефакты для разработки.

## Что уже есть

- `docker-compose.yml` для dev-стека;
- PostgreSQL с `pgvector` (`pgvector/pgvector:pg17`);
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

## Как запускать

Минимальный стек для async scan теперь выглядит так:

- `podman compose up -d postgres redis backend worker`

Опциональные профили:

- vector layer: `podman compose --profile vector up -d qdrant`
- local LLM runtime: `podman compose --profile ai up -d ollama`

Следующие логичные шаги:
- retry/backoff и dedupe policy для worker jobs;
- init-процедуры для создания расширений и подготовительных данных;
- отдельные очереди для тяжёлых post-scan stages.
