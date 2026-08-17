# Feature Specification: Flibusta ZIP ingestion

**Feature Branch**: `[004-flibusta-zip-ingestion]`  
**Created**: 2026-04-01  
**Status**: Implemented  
**Input**: User description: "Для процесса сканирования важно знать, что основная библиотека хранится в zip файлах по пути `Z:\\fb2.Flibusta.Net\\`; нужен ingestion для Flibusta-style zip layout."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Сканирование библиотеки в zip-архивах (Priority: P1)

Администратор подключает `storage_root`, где книги лежат в zip-архивах, и scanner обнаруживает книги внутри архивов как ingestable units, а не игнорирует их как бинарный шум.

**Why this priority**: Для реального пользовательского набора данных текущий scanner иначе не видит основную библиотеку.

**Independent Test**: Можно положить `fb2` в тестовый zip-архив, запустить `POST /api/v1/admin/scan` и получить созданные `content_items` / `content_files`.

**Acceptance Scenarios**:

1. **Given** `storage_root` содержит zip-архив с `fb2`, **When** scanner запускается, **Then** книга внутри архива обнаруживается как отдельная ingestable запись.
2. **Given** архив содержит несколько поддерживаемых книг, **When** scan завершается, **Then** каждая книга внутри архива учитывается отдельно в persisted output.

---

### User Story 2 - Извлечение metadata и text из zip-backed fb2 (Priority: P1)

Система извлекает metadata и text для `fb2`, лежащих внутри zip-архивов, без обязательной предварительной распаковки библиотеки вручную.

**Why this priority**: Простое discovery без metadata/text не даёт каталогу и reader достаточно данных.

**Independent Test**: На zip-архиве с `fb2` можно отдельно проверить title/summary/language и persisted `content_texts` / `text_chunks`.

**Acceptance Scenarios**:

1. **Given** zip-backed `fb2`, **When** ingestion выполняет metadata extraction, **Then** title и базовые поля каталога извлекаются как для обычного `fb2`.
2. **Given** zip-backed `fb2`, **When** ingestion выполняет text extraction, **Then** persisted `content_texts` и `text_chunks` создаются корректно.

---

### User Story 3 - Честная observable модель для archive-backed файлов (Priority: P2)

Администратор и API видят, что файл пришёл из zip-контейнера, и система не обещает неподдерживаемые download semantics там, где их ещё нет.

**Why this priority**: Иначе UI будет вводить в заблуждение, показывая как будто обычный файловый download path.

**Independent Test**: На zip-backed записи можно проверить persisted `relative_path`, `raw_metadata_json` и `is_available` semantics.

**Acceptance Scenarios**:

1. **Given** zip-backed книга, **When** persisted `content_file` создаётся, **Then** он сохраняет archive-aware identity и не маскируется под обычный файловый путь.
2. **Given** archive-backed файл ещё не поддерживает прямой download, **When** запись появляется в detail API, **Then** она не рекламируется как напрямую downloadable.

### Edge Cases

- Что происходит с битым zip-архивом?
- Что делать, если внутри архива лежат неподдерживаемые форматы?
- Как вести себя, если в одном zip несколько `fb2` с одинаковыми именами в разных каталогах?
- Что произойдёт при повторном scan того же архива после изменения его mtime?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST уметь обнаруживать поддерживаемые книги внутри zip-архивов во время discovery.
- **FR-002**: MVP zip support MUST как минимум покрывать `fb2` внутри zip-контейнеров.
- **FR-003**: Система MUST извлекать metadata из zip-backed `fb2` без ручной распаковки библиотеки.
- **FR-004**: Система MUST извлекать text, создавать `content_texts` и `text_chunks` для zip-backed `fb2`.
- **FR-005**: Persisted `content_files` MUST сохранять archive-aware identity, достаточную для повторного scan и диагностики.
- **FR-006**: Archive-backed content files MUST не помечаться как напрямую downloadable, если download semantics ещё не реализованы.
- **FR-007**: Scan job и ingest events MUST продолжать работать для zip-backed книг без падения всего job на одном проблемном архиве.
- **FR-008**: Для zip-backed ingestion MUST существовать автоматические backend tests для discovery, metadata extraction и text extraction.

### Key Entities *(include if feature involves data)*

- **Archive-backed discovered file**: логическая ingestable запись, представляющая книгу внутри zip-контейнера.
- **Archive-aware Content File**: persisted `content_file`, содержащий идентичность архива и внутреннего entry path.
- **ZIP-backed FB2 Text**: извлечённый текст из `fb2`, прочитанного из zip-контейнера.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Scanner обнаруживает `fb2` внутри zip-архива как ingestable записи.
- **SC-002**: Zip-backed `fb2` создают корректные `content_items`, `content_files`, `content_texts` и `text_chunks`.
- **SC-003**: Archive-backed `content_files` не создают ложные download expectations в API/UI.
- **SC-004**: Новый путь подтверждён backend tests на synthetic zip fixtures.

## Assumptions

- Для MVP достаточно поддержать `fb2` внутри zip; richer archive strategies для других форматов можно добавить позже.
- Browser reader для zip-backed книг может работать через persisted text layer без прямого открытия файла из архива.
- Полноценный direct download archive member и workerized archive parsing остаются за рамками этого slice.

## Evolution: optional INPX catalog (2026-08)

Flibusta copies often ship a MyHomeLib `*.inpx` sidecar. Scan now treats it as optional enrichment:

- If `*.inpx` is present at the storage-root top level (or one directory down), bibliographic fields come from INPX and zip members are matched by `FILE`/`LIBID`.
- If INPX is absent — typical for arbitrary document roots — discovery and fb2/epub/pdf parsers stay unchanged.
- Deleted INPX rows (`DEL=1`) are ignored. Unmatched members fall back to file parsers.
- A newer INPX after `last_scan_at` disables archive fast-skip so existing catalog rows can be enriched without re-reading every fb2 body.

## Validation

- `uv run pytest tests/test_admin_api.py tests/test_content_items_api.py tests/test_ingestion_metadata.py tests/test_ingestion_text.py tests/test_inpx.py` ✅
