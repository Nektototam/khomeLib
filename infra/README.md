# Infra

Здесь хранятся локальные инфраструктурные артефакты для разработки.

## Что уже есть

- `docker-compose.yml` для dev-стека;
- PostgreSQL с `pgvector`;
- Redis;
- backend service на базе `uv` и `Python 3.13`;
- worker service на базе того же backend image;
- опциональные сервисы `Qdrant` и `Ollama` через compose profiles.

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

## Как запускать

Минимальный стек для async scan теперь выглядит так:

- `podman compose up -d postgres redis backend worker`

Следующие логичные шаги:
- retry/backoff и dedupe policy для worker jobs;
- init-процедуры для создания расширений и подготовительных данных;
- отдельные очереди для тяжёлых post-scan stages.
