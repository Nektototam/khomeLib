# Аристотель (khomeLib)

`khomeLib` остаётся именем репозитория и рабочим codename, а пользовательское имя продукта фиксируется как **`Аристотель`**.

Мета-проект для разработки локальной AI-ориентированной книжной системы поверх NAS-библиотеки в стиле Flibusta и других подключаемых каталогов с книгами и документами.

**Полная документация:** [docs/index.md](docs/index.md) — пользовательская, операторская и техническая документация с навигацией по аудиториям.

## Зачем этот репозиторий

Этот репозиторий фиксирует отправную точку проекта:

- продуктовую идею;
- границы MVP;
- архитектуру;
- технические решения;
- дорожную карту реализации;
- каркас каталогов для дальнейшей разработки.

## Целевой результат

Собрать локальную систему `Аристотель`, которая:

- индексирует библиотеку книг и документов, размещённых на NAS и в других подключаемых каталогах;
- предоставляет современный веб-интерфейс для metadata-only поиска по общему каталогу, чтения и персональной работы с текстом;
- поддерживает базовую аутентификацию, персонализацию и простую модель ролей, где админ — это один из пользователей;
- поддерживает OPDS-доступ для внешних читалок;
- добавляет AI-возможности: retrieval/semantic-инструменты вне catalog fallback, вопросы к конкретной книге и объяснение сложных мест.

## Продуктовый фокус

На текущем этапе зафиксированы три главные цели продукта `Аристотель`:

1. **Персонализированная библиотека с базовой аутентификацией**  
   Все пользователи входят в систему под личным аккаунтом, а админ отличается только ролью. Настройки, scan/ingestion и операторские действия доступны только админу.
   Общий каталог остаётся metadata-only, author-first и показывает results workspace только после выбора автора, а полнотекстовый поиск работает только в личной библиотеке пользователя.
2. **Полноценная читалка как личное рабочее пространство**  
   В приоритете прогресс чтения, история, заметки, выделения, закладки, статистика и другой личный контекст вокруг книги.
3. **"Школа Аристотеля" как первый AI-слой поверх чтения**  
   Начальный AI-MVP фокусируется на вопросах к тексту и объяснении сложных мест, а затем начинает использовать накопленный пользовательский контекст.

## Принцип хранения

Система должна работать не только с NAS, но и с несколькими источниками данных одновременно. Базовая модель хранения — это список подключаемых `storage roots`, например:

- NAS share;
- локальная папка на хосте сервера;
- внешний диск;
- отдельный каталог с документами вне основной книжной библиотеки.

Каждый такой источник индексируется единообразно, но сохраняет информацию о своём типе и физическом расположении.

## Зафиксированный baseline стека

- Backend/runtime: Python `3.13.x`, `FastAPI`, `SQLAlchemy 2`, `Alembic`, `psycopg 3`, `uvicorn`, `uv`.
- Database/vector layer: PostgreSQL `17.x` + `pgvector` как основной vector backend; `Qdrant` остаётся опциональным расширением, а не дефолтом.
- Background jobs: отдельный Redis-backed worker сейчас обрабатывает `scan` jobs; embeddings/reindex/backfill остаются будущими worker stages. Тяжёлые ingest-операции не выполняются внутри HTTP request/response цикла.
- Frontend/runtime: Node.js `22.x`, `Next.js 16.x` (actual: 16.2.4 per package.json), `React 19`, `TypeScript 5.8`.
- Frontend UI baseline для следующей итерации UX: `Tailwind CSS`, `Radix UI`, `shadcn/ui`, `react-hook-form`, `Zod`, `TanStack Table`, `Lucide`; не развивать собственные UI primitives и form/table infrastructure без крайней необходимости.
- Local AI runtime: `Ollama` как опциональный локальный провайдер моделей; локальный deterministic fallback остаётся допустимым для dev/smoke-сценариев.
- Deployment: контейнеризированная инфраструктура с явно зафиксированными версиями образов; политика проекта — без `latest` tags для runtime-сервисов.

Детали baseline, правил по самодельщине, фоновых задачах и версионированию зафиксированы в `docs/adr/0001-initial-technical-stack.md` и `docs/adr/0004-platform-baseline-and-versioning.md`.

## Версионная политика и release workflow

Каноническая продуктовая версия хранится в корневом `version.json`. От неё синхронизируются product-version surfaces репозитория, а чувствительные release surfaces вроде API namespace, `alembic head`, parser traceability, AI runtime contract и pinned infra images проверяются как validation-only surfaces.

Основные команды из корня репозитория:

- `task version:show`
- `task version:set VERSION=0.2.0`
- `task version:check`
- `task release:check`

`task release:check` теперь сначала валидирует version policy, а затем прогоняет backend/frontend quality gate. GUI также показывает текущую продуктовую версию в глобальной оболочке frontend, чтобы релизный срез можно было проверить не только по терминалу, но и глазами.

## Структура репозитория

- `docs/` — vision, MVP, архитектура, roadmap, ADR, схема БД, API-контракт и ingestion pipeline
- `specs/` — SDD-спецификации продуктовых и платформенных vertical slices
- `backend/` — FastAPI API, ORM/Alembic, ingestion services и worker entrypoint (`backend/app/worker.py`)
- `frontend/` — Next.js web UI
- `worker/` — краткая operator/developer документация по worker runtime
- `infra/` — deployment и инфраструктурные артефакты
- `scripts/` — служебные скрипты
- `data/` — локальные runtime-данные и заглушки

## Процесс разработки

Дальше проект ведётся в режиме **Spec Kit / SDD (Specification-Driven Development)** для всех крупных инкрементов.

Параллельно с этим допустимо использовать **`beads` как слой управления тикетами и backlog**, не конкурирующий со `specs/`:

- `beads` отвечает за входящий поток работы: новые идеи, баги, follow-up задачи, техдолг, приоритизацию и связи между тикетами;
- `specs/` используются, когда тикет уже созрел до отдельного product/technical slice и требует формального `spec.md`;
- `plan.md` и `tasks.md` остаются execution-артефактами для конкретной спецификации, а не общей очередью задач.

Иными словами, рабочая цепочка выглядит так: **`bead -> spec -> plan/tasks -> implementation`**.

Это означает:

- проект инициализирован официальным GitHub Spec Kit;
- конституция проекта хранится в `.specify/memory/constitution.md`;
- новые эпики и крупные vertical slices сначала фиксируются в `specs/` в формате Spec Kit;
- сначала согласуются user stories, requirements и success criteria;
- затем строятся plan/tasks и только после этого идёт реализация.

Практическое правило простое:

- не каждая бусина обязана становиться спецификацией;
- но каждая существенная cross-cutting или user-facing задача должна пройти через `specs/` перед реализацией;
- задачи, уже разложенные в `specs/*/tasks.md`, не нужно дублировать в `beads` как отдельный execution-plan.

Стартовые спецификации уже заведены:

- `specs/001-admin-ingestion-mvp/spec.md`
- `specs/002-catalog-frontend-mvp/spec.md`
- `specs/003-reader-mvp/spec.md`

Рабочий entrypoint Spec Kit в этом репозитории — `specify` через `uvx`, а в Copilot доступны slash-команды семейства `/speckit.*`, добавленные при инициализации.

## Текущий фокус

Проект уже прошёл начальные catalog/reader/admin slices и сейчас развивается вокруг `specs/022-conversational-core/`:

1. chat как основной интерфейс (`/` и `/chat`);
2. server-side conversation history в PostgreSQL;
3. hierarchical retrieval: personal context -> library metadata/semantic search -> on-demand chunks;
4. tool-calling companion с reader handoff через `suggested_actions`;
5. operator/eval surface для conversational regression checks.

Новые крупные user-facing изменения по-прежнему стоит фиксировать в `specs/`, но стартовый roadmap 001-003 больше не описывает актуальное состояние проекта.

## Статус

Сейчас это рабочий backend/frontend skeleton с реальными SQLAlchemy-backed handlers для `storage_roots`, `content_items`, `admin/scan-jobs`, `admin/ingest-events`, auth/session, reader и AI routes. `admin/scan` ставит persisted job в Redis-backed очередь, worker выполняет scan и обновляет `scan_jobs.stats`; каталог остаётся metadata-only, reader materializes user-scoped personal copies, а conversational core хранит threads/turns в PostgreSQL и использует `template`, `ollama` или `openrouter` chat provider.

## Локальный запуск

Рекомендуемый режим — **гибридный**: `postgres` + `redis` в контейнерах, backend/worker/frontend локально.

```bash
task setup
task infra:up
task backend:migrate
task backend:dev      # terminal 1
task backend:worker   # terminal 2
task frontend:dev     # terminal 3
```

| URL | Назначение |
|-----|------------|
| `http://127.0.0.1:3000` | Frontend |
| `http://127.0.0.1:8000/api/v1` | Backend API |
| `http://127.0.0.1:8000/opds/v1` | OPDS |

**Подробные инструкции** (setup, compose, smoke library, AI, troubleshooting):

- [docs/operator/install.md](docs/operator/install.md)
- [docs/operator/storage-roots-and-scan.md](docs/operator/storage-roots-and-scan.md)
- [docs/operator/ai-providers.md](docs/operator/ai-providers.md)
- [docs/operator/troubleshooting.md](docs/operator/troubleshooting.md)

Quality gates: `task quality`, `task release:check`.
