# khomeLib / Аристотель — Copilot working profile

Проект — локальная AI-ориентированная книжная система поверх NAS/локальных библиотек. Рабочий стиль: spec-first для крупных изменений, минимальные инкременты, явная проверка контрактов и privacy-first observability.

## Runtime и quality gates

- Backend: Python 3.13, FastAPI, SQLAlchemy 2, Alembic, Pydantic Settings, PostgreSQL/pgvector; тесты используют SQLite override.
- Frontend: Node.js 26, Next.js App Router, React 19, TypeScript, Vitest.
- Из корня доступны `task backend:test`, `task backend:lint`, `task frontend:typecheck`, `task frontend:test`, `task version:check`.
- Для backend-команд из `backend/` предпочитай `uv run ...`; для frontend-команд из `frontend/` — `npm run ...`.

## Работа с моделями проекта

- Не путай три типа моделей:
	- SQLAlchemy ORM модели в `backend/app/models/`;
	- Pydantic API schemas/settings в `backend/app/schemas/` и `backend/app/core/config.py`;
	- AI runtime модели/провайдеры в `backend/app/services/ai.py` и `backend/app/services/semantic.py`.
- AI runtime contract включает provider/model/backend/dimensions и считается release-sensitive surface. При изменениях обновляй docs/tests и проверяй `task version:check`.
- `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` сейчас закреплён на `64`; не меняй его без миграции pgvector/ORM и явного reindex/backfill плана.
- Секреты не коммитить. Локальные ключи живут только в `.env`; пример безопасных профилей — в `.env.example`.
- Default dev-профиль должен оставаться работоспособным без внешних ключей: `template` chat + `local-hash-v2` embeddings.
- Для quality/cloud-профиля используй OpenRouter только через env: `KHOMELIB_AI_CHAT_PROVIDER=openrouter`, `KHOMELIB_OPENROUTER_API_KEY`, optional rerank.
- Для private/local-профиля используй Ollama через env и compose profile `task infra:up-ai`; fallback должен оставаться graceful.

## Security и данные

- Не логируй request bodies, excerpts, токены, ключи, cookies, raw text книг и пользовательские личные артефакты.
- Общий каталог остаётся metadata-only; full-text работает через user-scoped runtime artifacts.
- Новые endpoints должны быть bounded, с pagination/limits, server-side auth/authorization и тестами.
