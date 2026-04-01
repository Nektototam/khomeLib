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

Дальше проект ведётся в режиме **SDD (Specification-Driven Development)** для всех крупных инкрементов.

Это означает:
- новые эпики и крупные vertical slices сначала фиксируются в `specs/`;
- сначала согласуются user scenarios, scope и acceptance criteria;
- затем идёт реализация;
- после проверки спецификация переводится в `verified`.

Стартовые спецификации уже заведены:
- `specs/001-admin-ingestion-mvp/spec.md`
- `specs/002-catalog-frontend-mvp/spec.md`
- `specs/003-reader-mvp/spec.md`

Отдельно: в текущем shell `speckit` CLI не найден в `PATH`, поэтому репозиторий не делает ставку на обязательную доступность CLI. Но сама структура `specs/` подготовлена так, чтобы её можно было использовать и вручную, и через `speckit`, если он доступен в другом окружении.

## Ближайшие шаги

1. Работать по `specs/002-catalog-frontend-mvp` и поднять frontend skeleton.
2. Работать по `specs/003-reader-mvp` и подготовить reader-oriented persisted stages.
3. Завести worker service и перевести `001-admin-ingestion-mvp` от sync-runner к background execution.
4. Добавить retry semantics и job orchestration.
5. После этого открыть следующий SDD-эпик для embeddings / semantic search.

## Статус

Сейчас это documentation-first проект с уже созданным backend skeleton на FastAPI, локальной dev-конфигурацией сервисов и стартовым ORM/Alembic слоем. Backend синхронизирован через `uv`, использует Python `3.13`, проходит тесты и чистый `ruff check`, а `storage_roots`, `content_items`, `admin/scan-jobs`, `admin/ingest-events` и `ai` уже переведены на реальные SQLAlchemy-backed handlers с поддержкой физических `content_files`; `admin/scan` выполняет базовый synchronous runner, извлекает начальные metadata и сохраняет базовый текст в `content_texts`/`text_chunks`.
