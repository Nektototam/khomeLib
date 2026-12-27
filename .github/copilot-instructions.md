# khomeLib / Аристотель — Copilot working profile

Проект — локальная AI-ориентированная книжная система поверх NAS/локальных библиотек. Полные правила и команды см. в корневом [AGENTS.md](../AGENTS.md).

Рабочий стиль: spec-first для крупных изменений, минимальные инкременты, явная проверка контрактов и privacy-first observability.

## Runtime и quality gates

- Backend: Python 3.13, FastAPI, SQLAlchemy 2, Alembic, Pydantic Settings, PostgreSQL/`pgvector:pg18`, Redis 7.4; тесты используют SQLite override.
- Frontend: Node.js 26, Next.js 16 (App Router), React 19, TypeScript 6, Vitest.
- Из корня доступны `task backend:test`, `task backend:lint`, `task frontend:typecheck`, `task frontend:test`, `task quality`, `task version:check`, `task release:check`.
- Для backend-команд из `backend/` предпочитай `uv run ...`; для frontend-команд из `frontend/` — `npm run ...`.

## Работа с моделями проекта

- Не путай три типа моделей:
	- SQLAlchemy ORM модели в `backend/app/models/`;
	- Pydantic API schemas/settings в `backend/app/schemas/` и `backend/app/core/config.py`;
	- AI runtime модели/провайдеры в `backend/app/services/ai.py`, `backend/app/services/llm_client.py` и `backend/app/services/semantic.py`.
- AI runtime contract включает provider/model/backend/dimensions и считается release-sensitive surface. При изменениях обновляй docs/tests и проверяй `task version:check`.
- `KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS` сейчас закреплён на `64`; не меняй его без миграции pgvector/ORM и явного reindex/backfill плана.
- Секреты не коммитить. Локальные ключи живут только в `.env`; пример безопасных профилей — в `.env.example`.
- Default dev-профиль должен оставаться работоспособным без внешних ключей: `template` chat + `local-hash-v2` embeddings.
- Поддерживаемые cloud/external профили: `gemini` (`KHOMELIB_GEMINI_API_KEY`) и `openai_compatible` (через env); fallback должен оставаться graceful.
- Fail-soft телеметрия расхода LLM/TTS отправляется в центральный ledger Pasparto (`POST /api/v1/ai-usage/ingest` с `X-API-Key`).

## Security и данные

- Не логируй request bodies, excerpts, токены, ключи, cookies, raw text книг и пользовательские личные артефакты.
- Общий каталог остаётся metadata-only; full-text работает через user-scoped runtime artifacts.
- Новые endpoints должны быть bounded, с pagination/limits, server-side auth/authorization и тестами.
