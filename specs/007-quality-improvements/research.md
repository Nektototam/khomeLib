# Research: Quality Improvements — Batch 1

**Feature**: 007-quality-improvements
**Date**: 2026-04-02
**Status**: Complete (as-built documentation)

---

## Decision 1: HTTP Basic Auth

**Question**: Какой механизм аутентификации использовать для admin-эндпоинтов?

**Decision**: HTTP Basic Auth через FastAPI `HTTPBasic` security scheme; credentials в `.env` как `KHOMELIB_ADMIN_USERNAME` / `KHOMELIB_ADMIN_PASSWORD`.

**Rationale**:
- Простейший механизм, поддерживаемый всеми HTTP-клиентами и curl.
- Не требует сессий, токенов или баз данных авторизации.
- Достаточен для personal/LAN-развёртывания против случайных клиентов.
- Credentials сравниваются через `secrets.compare_digest()` — защита от timing attacks.

**Alternatives considered**:
- JWT Bearer tokens — избыточно, требует state; YAGNI для LAN-сервиса.
- API Keys в заголовке — нет стандартного browser-side prompt; Basic практичнее для curl/Postman.
- OAuth2 — категорически избыточно для self-hosted personal library.

**Implementation**: `backend/app/core/auth.py`, `HTTPBasic(auto_error=False)` — когда `KHOMELIB_ADMIN_PASSWORD` пустой (дефолт), зависимость пропускает проверку; все admin routes подключают dependency на уровне `router = APIRouter(dependencies=[Depends(verify_admin_credentials)])`.

---

## Decision 2: PostgreSQL FTS vs ILIKE

**Question**: Как реализовать FTS для PostgreSQL, сохранив SQLite-совместимость в тестах?

**Decision**: Диалект-зависимый выбор в рантайме через `db.get_bind().dialect.name == "postgresql"`. На PG — `to_tsvector('simple', ...)` + `plainto_tsquery('simple', q)`. На SQLite — `ilike` fallback.

**Rationale**:
- Тесты в конфигурации SQLite in-memory: pgvector и tsvector недоступны.
- Нет смысла заменять весь конфиг тестов — SQLite дешевле и быстрее для unit tests.
- FTS с конфигурацией `simple` охватывает все языки (нет стемминга, чистое совпадение по токенам); корректная работа для английских и русских запросов без установки словарей.
- GIN-индекс (`ix_content_items_fts_simple`) превращает FTS из O(n) в O(log n) + битовое сканирование.

**Alternatives considered**:
- trigram index (`pg_trgm`) — работает с ILIKE, но менее эффективен для длинных запросов; требует `unaccent` для кириллицы.
- Внешний поисковый движок (Meilisearch, Typesense) — избыточно, нет горизонтального масштабирования у personal library.
- Поддержка конфигурации `russian` сразу — отложено: требует установки `snowball` dictionary; добавить в следующей миграции.

**Implementation**: `_build_text_search_clause(db, q)` в `content_items.py`; то же переиспользуется в `opds.py` через прямой вызов.

---

## Decision 3: DB-Level Pagination

**Question**: Как изменить `list_content_items` и сигнатуру route чтобы не ломать тесты?

**Decision**: Изменить сигнатуру `list_content_items(db, q, limit, offset) → tuple[list[ContentItem], int]`. Route перестаёт делать Python-слайс; `total` берётся из отдельного `COUNT(*)` запроса.

**Rationale**:
- Два запроса (COUNT + SELECT LIMIT/OFFSET) — стандартная практика для cursor-free pagination.
- Оба запроса используют одинаковый набор WHERE-условий — нет рассинхронизации.
- `selectinload` убран для `content_texts` и `text_chunks` из `list_content_items` — они не нужны для card view и вызывали N+1 загрузку при больших выборках.

**Alternatives considered**:
- Keyset pagination (cursor-based) — корректнее при мутациях, но требует cursor-aware клиент; сложнее для простого каталога без real-time updates.
- Window functions (`ROW_NUMBER OVER`) — избыточно.

---

## Decision 4: ScanJob.started_at Fix

**Question**: Где именно устанавливать `started_at`?

**Decision**: В `process_scan_payload()` в `scan_worker.py`, сразу после получения job из DB и до вызова `run_basic_scan`. Запись через явный `db.commit()` сразу — чтобы значение не терялось при exception.

**Rationale**:
- `enqueue_scan_job` (admin service) ставит job в Redis; в этот момент worker ещё не прикоснулся к job.
- `started_at` семантически означает "когда началась обработка", а не "когда поставлено в очередь".
- Commit до `run_basic_scan` защищает значение от rollback при ошибке сканирования.

**Alternatives considered**:
- Обновить в `run_basic_scan` (ingestion.py) в момент `status="running"` — уже там есть `persist_scan_job_progress(db, scan_job, stats, status="running")`, но ingestion не должен знать о смысле `started_at`.

---

## Decision 5: debug=False Default

**Question**: Нужен ли отдельный `.env.example`?

**Decision**: Только изменить дефолт в `Settings.debug`. Добавить `KHOMELIB_DEBUG=true` в `.env.example` если таковой появится, а не сейчас.

**Rationale**: Принцип "secure by default" — production-деплой без `.env` должен быть безопасным. `debug=True` включает трейсбеки в HTTP-ответах и отключает кеши FastAPI.

---

## Decision 6: local-hash Naming

**Question**: Переименовать провайдер или только задокументировать?

**Decision**: Добавить документирующий комментарий в `config.py`. Enum-значение `"local-hash"` остаётся неизменным для совместимости с уже существующими `.env` файлами и persisted records.

**Rationale**: Переименование `"local-hash"` → `"lexical-hash"` сломало бы любой `.env` с `KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER=local-hash`. Технический долг задокументирован; переименование возможно при следующей breaking change версии.

---

## Open Questions (deferred)

| Question | Deferred To |
|---|---|
| JSON → VECTOR(N) column migration | specs/007-pgvector-native-column |
| russian FTS config (snowball) | Future spec |
| Reader text pagination | specs/008-reader-chunked-api |
| Admin auth: upgrade to JWT for multi-user | Future spec (if needed) |
