# Feature Specification: Quality Improvements — Batch 1

**Feature Branch**: `007-quality-improvements`
**Created**: 2026-04-02
**Status**: Implemented
**Input**: Code review analysis of existing MVP slices; 8 concrete issues identified.

## Context

После реализации MVP (slices 001–006) аудит выявил 8 технических проблем, которые нужно исправить до следующей фазы развития:

1. **In-memory pagination** в `list_content_items` — LIMIT/OFFSET в Python, без COUNT на уровне БД.
2. **JSON-хранение эмбеддингов** — `embedding_json: JSON` вместо `VECTOR(N)` в pgvector *(деferred → specs/007-pgvector-native-column)*.
3. **`debug=True` по умолчанию** — небезопасно в production-окружении.
4. **ilike-поиск** — не масштабируется; нет GIN-индекса для FTS.
5. **`ScanJob.started_at` устанавливается при постановке в очередь** — поле должно отражать момент фактической обработки.
6. **Нет аутентификации на `/admin/*`** — любой HTTP-клиент может запустить scan или backfill.
7. **Reader возвращает полный текст** — нет пагинации по `text_chunks` *(deferred → specs/008-reader-chunked-api)*.
8. **Провайдер `local-hash` позиционируется как semantic** — вводит в заблуждение, на самом деле лексическое CRC32-хеширование.

Этот slice закрывает пункты **1, 3, 4, 5, 6, 8** напрямую. Пункты 2 и 7 задокументированы как отдельные спеки.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Безопасный оператор-доступ к admin-эндпоинтам (Priority: P1)

Оператор, запускающий `Аристотель` в публично-доступной LAN, хочет защитить `/admin/*` паролем, чтобы случайный HTTP-клиент не запустил scan или backfill.

**Why this priority**: Любой пользователь в LAN может вызвать `POST /admin/scan`, что ресурсоёмко и потенциально деструктивно.

**Independent Test**: `POST /api/v1/admin/scan` без credentials → 401 если `KHOMELIB_ADMIN_PASSWORD` установлен; 202 с правильными credentials.

**Acceptance Scenarios**:

1. **Given** `KHOMELIB_ADMIN_PASSWORD=secret`, **When** клиент вызывает `/admin/scan` без Authorization header, **Then** сервер возвращает 401 с `WWW-Authenticate: Basic`.
2. **Given** правильные credentials, **When** клиент вызывает любой `/admin/*` endpoint, **Then** эндпоинт работает как прежде.
3. **Given** `KHOMELIB_ADMIN_PASSWORD=""` (пустой, дефолт), **When** клиент вызывает `/admin/scan`, **Then** аутентификация не требуется (backwards-compatible).

---

### User Story 2 — Масштабируемый каталог с DB-пагинацией (Priority: P1)

Оператор с 50,000+ книгами не должен ждать, пока сервер загрузит весь каталог в память, чтобы вернуть первые 20 записей.

**Why this priority**: В-предыдущей наивной реализации `GET /content-items?limit=20` загружает 50k записей, а потом обрезает.

**Independent Test**: SQL-запрос в DB не должен содержать full scan без LIMIT; `total` должен быть результатом отдельного `COUNT(*)`.

**Acceptance Scenarios**:

1. **Given** каталог с 1000 записями, **When** `GET /content-items?limit=20&offset=40`, **Then** ответ содержит 20 записей и `total=1000` без загрузки остальных 980 в память.
2. **Given** поиск с `q=Стругацкий`, **When** запрос выполняется на PostgreSQL, **Then** используется `to_tsvector/plainto_tsquery` с GIN-индексом.

---

### User Story 3 — FTS-поиск по каталогу (Priority: P2)

Пользователь ищет книги по запросу на естественном языке и хочет, чтобы сервер использовал возможности PostgreSQL FTS, а не последовательный scan с ILIKE.

**Why this priority**: ILIKE с `%pattern%` не использует индексы и не масштабируется при росте каталога.

**Independent Test**: На PostgreSQL `SELECT * FROM content_items WHERE ... @@` plan использует `ix_content_items_fts_simple` GIN-индекс (проверяется через EXPLAIN).

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Все `/admin/*` эндпоинты MUST быть защищены HTTP Basic Auth, если `KHOMELIB_ADMIN_PASSWORD` задан. Пустой пароль отключает auth (обратная совместимость).
- **FR-002**: `list_content_items` MUST выполнять `SELECT COUNT(*)` и `SELECT ... LIMIT/OFFSET` на уровне БД — без Python-слайсинга.
- **FR-003**: На PostgreSQL `list_content_items` и `opds.search_items` MUST использовать `to_tsvector('simple', ...)` + `plainto_tsquery('simple', q)` для полнотекстового поиска. Fallback на `ilike` для SQLite (тестовая среда).
- **FR-004**: Алembic миграция MUST добавить GIN-индекс на `content_items` для FTS с конфигурацией `simple`.
- **FR-005**: `ScanJob.started_at` MUST обновляться в момент начала фактической обработки worker'ом (не при постановке в очередь).
- **FR-006**: `debug` в `Settings` MUST иметь дефолт `False`.
- **FR-007**: Документация провайдера `local-hash` MUST явно указывать, что это лексическое хеширование, а не настоящий semantic.
- **FR-008**: Все существующие тесты MUST продолжать проходить; новые edge cases для auth добавляются в `test_admin_api.py`.
- **FR-009**: `ruff check app/` MUST не выдавать ошибок.

### Key Entities *(include if feature involves data)*

- **ScanJob**: поле `started_at` теперь отражает реальный момент начала обработки.
- **ContentItem**: получает GIN-индекс для FTS; поиск теперь более точный и быстрый.
- **ChunkEmbedding**: без изменений в этом slice (pgvector migration → spec 007).
- **Settings**: `debug=False`, `admin_username`, `admin_password` добавлены.

### Success Criteria

- 54/54 тестов проходят.
- `ruff check app/` — чистый.
- `POST /admin/scan` без пароля возвращает 401 при заданном `KHOMELIB_ADMIN_PASSWORD`.
- SQL лог при `GET /content-items?q=test` показывает `to_tsvector` на PostgreSQL.
- `ScanJob.started_at` в тестах отражает момент вызова `process_scan_payload`, а не `enqueue_scan_job`.

### Out of Scope

- pgvector VECTOR(N) column — specs/007-pgvector-native-column
- Reader chunked API — specs/008-reader-chunked-api
- Frontend изменения
- russian FTS configuration
