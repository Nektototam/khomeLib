# Установка и запуск

Как развернуть Аристотель локально для разработки или self-host на NAS-хосте.

## Содержание

- [Требования](#требования)
- [Первоначальная настройка](#первоначальная-настройка)
- [Рекомендуемый dev-режим (hybrid)](#рекомендуемый-dev-режим-hybrid)
- [Полный стек в контейнерах](#полный-стек-в-контейнерах)
- [Опциональные профили](#опциональные-профили)
- [Первый запуск с данными](#первый-запуск-с-данными)
- [Порты и URL](#порты-и-url)
- [Проверка работоспособности](#проверка-работоспособности)
- [Quality gates](#quality-gates)

---

## Требования

| Компонент | Версия |
|-----------|--------|
| Python | 3.13.x (`uv`) |
| Node.js | ≥ 26.x (current LTS) |
| PostgreSQL | 18.x + `pgvector` |
| Redis | 7.x |
| Task runner | `go-task` (`task`) |
| Container runtime | Podman или Docker Compose |

Опционально: Ollama (локальный AI), Calibre `ebook-convert` (reader export).

**Связанные документы:** [adr/0001-initial-technical-stack.md](../adr/0001-initial-technical-stack.md), [AGENTS.md](../../AGENTS.md)

---

## Первоначальная настройка

Из корня репозитория:

```bash
task setup          # backend (uv sync) + frontend (npm install)
cp .env.example .env   # Linux/macOS; на Windows: Copy-Item .env.example .env
```

Отредактируйте `.env` при необходимости (DB password, AI provider). Справочник переменных: [configuration-reference.md](configuration-reference.md).

---

## Рекомендуемый dev-режим (hybrid)

**Идея:** инфраструктура в контейнерах, код backend/frontend/worker — локально (быстрый hot reload).

```bash
task infra:up           # postgres + redis (docker compose или podman compose — автоопределение)
task backend:migrate    # alembic upgrade head
```

Если автоопределение выбрало не тот runtime:

```bash
task infra:up COMPOSE_CMD="podman compose"
# или в .env: COMPOSE_CMD=podman compose
```

Три терминала:

```bash
task backend:dev        # http://127.0.0.1:8000/api/v1
task backend:worker     # scan queue consumer
task frontend:dev       # http://127.0.0.1:3000
```

Эквивалент без `task`:

```bash
cd infra && podman compose up -d postgres redis
cd backend && uv run alembic upgrade head
cd backend && uv run uvicorn app.main:app --reload
cd backend && uv run python -m app.worker
cd frontend && npm run dev
```

### Логи

| Процесс | Путь |
|---------|------|
| Backend | `backend/logs/backend/backend.log` |
| Access | `backend/logs/backend/access.log` |
| Worker | `backend/logs/worker/worker.log` |
| Frontend dev | `frontend/logs/frontend-dev.log` |

---

## Полный стек в контейнерах

Если нужен async ingestion целиком в compose:

```bash
task infra:up-full
# или: cd infra && podman compose up -d postgres redis backend worker
```

Frontend по-прежнему удобнее запускать локально для UI-разработки.

Рабочая копия для целевого хоста собирается отдельно: [setup.md](setup.md). Её команды — `task setup:up` и `task setup:update`.

---

## Опциональные профили

Из `infra/`:

```bash
podman compose --profile vector up -d qdrant   # optional vector store
podman compose --profile ai up -d ollama       # local LLM
```

Taskfile shortcuts:

```bash
task infra:up-vector
task infra:up-ai
```

После `infra:up-ai` настройте `.env` для Ollama — см. [ai-providers.md](ai-providers.md).

---

## Первый запуск с данными

1. Откройте `http://127.0.0.1:3000/register` — создайте первого пользователя (**admin**).
2. Подключите storage root и запустите scan — [storage-roots-and-scan.md](storage-roots-and-scan.md).
3. Откройте `/catalog` — книги должны появиться после успешного scan.
4. (Опционально) Smoke chat на `/` с `KHOMELIB_AI_CHAT_PROVIDER=template`.

Smoke library без NAS:

```
<repo-root>/data/smoke-library
```

---

## Порты и URL

| Сервис | URL / host:port |
|--------|-----------------|
| Frontend | `http://127.0.0.1:3000` |
| Backend API | `http://127.0.0.1:8000/api/v1` |
| OPDS | `http://127.0.0.1:8000/opds/v1` |
| PostgreSQL | `127.0.0.1:5432` |
| Redis | `127.0.0.1:6379` |
| Ollama (profile ai) | `http://127.0.0.1:11434` |

Frontend по умолчанию: `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/api/v1`

Версия продукта отображается в UI (синхронизация с `version.json`).

---

## Проверка работоспособности

### Readiness

```http
GET http://127.0.0.1:8000/api/v1/health/ready
```

Backend **operational ready** только когда доступны PostgreSQL **и** Redis. Process-up ≠ ready.

### Быстрый smoke checklist

- [ ] `/register` → вход работает
- [ ] `health/ready` → OK
- [ ] storage root + scan → `GET /content-items` не пуст
- [ ] worker log без fatal errors
- [ ] `/catalog` показывает книги после выбора автора
- [ ] `/` (чат) отвечает после login

Проблемы: [troubleshooting.md](troubleshooting.md)

---

## Quality gates

Из корня репозитория:

```bash
task version:check    # version surfaces
task quality          # lint + tests
task release:check    # version + quality + frontend build
```

**См. также:** [infra/README.md](../../infra/README.md), [versioning.md](../versioning.md)
