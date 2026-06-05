# Feature Specification: Catalog frontend MVP

**Feature Branch**: `[002-catalog-frontend-mvp]`  
**Created**: 2026-04-01  
**Status**: Implemented  
**Input**: User description: "Нужен первый пользовательский web UI поверх уже работающего catalog backend, чтобы видеть каталог, открывать карточку записи и понимать готовность материала к чтению и AI."

## Clarifications

### Session 2026-04-01

- Q: Должен ли MVP каталога включать поиск/фильтрацию? → A: Простой текстовый поиск по каталогу входит в MVP, но без расширенных фильтров.
- Q: Какая модель доступа нужна для MVP catalog frontend? → A: Каталог и карточка доступны анонимно; логин откладывается до будущих персональных функций.
- Q: Что должно происходить со связанными файлами на detail page? → A: На detail page показывается список файлов с download-ссылками, но без кнопки Read в рамках этого feature.
- Q: Какая модель пагинации нужна для MVP catalog list? → A: Обычная пагинация с переключением страниц / next-prev на основе limit/offset, без infinite scroll.

## Validation Notes

- Backend contract checks for catalog search and file download pass via `uv run pytest tests/test_content_items_api.py`.
- Frontend smoke/integration coverage for catalog list, detail/download, and text readiness passes via `npm run test` in `frontend/`.
- Frontend scaffold validates via `npm run typecheck` and `npm run build` in `frontend/`.
- Manual smoke flow was executed against a live local stack with frontend on `127.0.0.1:3000`, backend on `127.0.0.1:8000`, and containerized PostgreSQL/Redis. A sample storage root was scanned successfully, catalog search and pagination were verified, and the detail route rendered title, files, text readiness, and a concrete download URL.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Просмотр каталога в браузере (Priority: P1)

Пользователь открывает веб-интерфейс без обязательного логина, видит список материалов, которые уже были найдены и проиндексированы системой, может выполнить простой текстовый поиск по каталогу и перейти по обычной пагинации списка.

**Why this priority**: Это первый пользовательский выход из backend-only режима; без него проект не демонстрирует ценность ingest pipeline.

**Independent Test**: Можно локально открыть frontend, дождаться загрузки данных из backend и увидеть список `content_items` без перехода на другие страницы.

**Acceptance Scenarios**:

1. **Given** локально запущены backend и frontend, **When** пользователь открывает стартовую страницу, **Then** он видит список материалов из `GET /api/v1/content-items`.
2. **Given** пользователь вводит простой текстовый запрос, **When** каталог обновляет выдачу, **Then** интерфейс показывает элементы, соответствующие query, без перехода в расширенный режим фильтрации.
3. **Given** в каталоге результатов больше, чем помещается на одной странице, **When** пользователь переходит к следующей или предыдущей странице, **Then** интерфейс загружает соответствующую страницу результатов без infinite scroll.
4. **Given** backend временно недоступен, **When** пользователь открывает каталог, **Then** интерфейс показывает понятное error state вместо сломанной страницы.

---

### User Story 2 - Переход к карточке материала (Priority: P1)

Пользователь выбирает запись из каталога и открывает detail view с основной информацией о материале и доступными download-ссылками на связанные файлы.

**Why this priority**: Список без detail view не даёт проверить полезность метаданных, файлов и готовности к чтению.

**Independent Test**: Достаточно открыть запись из списка и убедиться, что detail page корректно загружает `content_item` и связанные данные.

**Acceptance Scenarios**:

1. **Given** в каталоге отображается элемент, **When** пользователь открывает его карточку, **Then** интерфейс показывает title, summary, author/metadata и связанные файлы.
2. **Given** у материала есть один или несколько связанных файлов, **When** пользователь открывает карточку, **Then** интерфейс показывает download-ссылки на эти файлы без попытки встроить reader в рамках данного feature.
3. **Given** пользователь открывает несуществующий идентификатор, **When** detail page не находит запись, **Then** интерфейс показывает корректный not-found или empty state.

---

### User Story 3 - Понимание готовности контента (Priority: P2)

Пользователь видит, есть ли у материала исходные файлы, извлечённый текст и базовая готовность для reader/AI-функций.

**Why this priority**: Это связывает frontend с реальной ценностью ingestion и помогает понять качество каталога.

**Independent Test**: На detail page можно отдельно проверить отображение `files` и `text-status` без внедрения полноценного reader.

**Acceptance Scenarios**:

1. **Given** материал имеет связанный файл и извлечённый текст, **When** пользователь открывает карточку, **Then** он видит file list и признак, что текст доступен.
2. **Given** материал найден, но text extraction не завершён, **When** пользователь открывает карточку, **Then** интерфейс явно показывает, что материал ещё не готов для reader/AI-опыта.

### Edge Cases

- Что происходит, если каталог пуст и backend возвращает пустой список?
- Что происходит, если простой текстовый поиск не находит ни одного результата?
- Что происходит, если после изменения поискового запроса текущая страница пагинации больше невалидна?
- Как отображать материал без summary, автора или других качественных метаданных?
- Что происходит, если detail page загрузил запись, но запрос на `files` или `text-status` завершился ошибкой?
- Что происходит, если у записи нет ни одного доступного downloadable файла?
- Как ведёт себя UI при очень длинных названиях, сериях или аннотациях?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST предоставить frontend skeleton, запускаемый локально в dev-режиме.
- **FR-002**: Frontend MUST загружать и отображать список `content_items` из backend API.
- **FR-003**: Catalog list и detail view MUST быть доступны без обязательной авторизации в рамках MVP.
- **FR-004**: Frontend MUST поддерживать простой текстовый поиск по каталогу без расширенных фильтров в рамках MVP.
- **FR-005**: Frontend MUST использовать обычную пагинацию списка на основе limit/offset или эквивалентного next/prev-контракта, без infinite scroll в рамках MVP.
- **FR-006**: Пользователь MUST иметь возможность перейти со списка на detail page конкретного `content_item`.
- **FR-007**: Detail page MUST загружать и отображать базовые данные контента, включая title, summary и доступные метаданные.
- **FR-008**: Detail page MUST показывать связанные файлы, используя API списка файлов для элемента.
- **FR-009**: Если у материала есть связанные файлы, detail page MUST предоставлять download-ссылки на них.
- **FR-010**: Detail page MUST показывать `text-status` или эквивалентный признак готовности контента к reader/AI.
- **FR-011**: Интерфейс MUST иметь корректные loading, empty, error и not-found состояния как минимум для list и detail сценариев.
- **FR-012**: Первый пользовательский UI MUST оставаться ориентированным на каталог и не перегружаться admin-функциями или встроенным reader.
- **FR-013**: Структура frontend-кода SHOULD позволять последующее добавление admin shell и reader без полной реорганизации проекта.
- **FR-014**: Должен существовать минимальный smoke-сценарий, подтверждающий локальный browse flow against local backend.

### Key Entities *(include if feature involves data)*

- **Content Item Summary**: Краткое представление элемента каталога для списка.
- **Content Item Detail**: Полное представление записи каталога для detail page.
- **Content File Summary**: Данные о доступных исходных файлах материала.
- **Text Status**: Сигнал о наличии или отсутствии извлечённого текста и готовности к reader/AI.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Пользователь может открыть локальный frontend и увидеть каталог без прямых обращений к API вручную.
- **SC-002**: Пользователь может выполнить простой текстовый поиск по каталогу и получить обновлённую выдачу без использования расширенных фильтров.
- **SC-003**: Для каждого отображаемого материала detail page показывает достаточно данных, чтобы понять наличие файлов и базовую готовность текста.
- **SC-004**: Для материала с файлами пользователь может скачать связанный файл напрямую с detail page.
- **SC-005**: Пользователь может переходить между страницами каталога через обычную пагинацию без infinite scroll.
- **SC-006**: Smoke-проверка локального browse flow завершается успешно на связке локального frontend и backend.

## Assumptions

- Текущий backend API (`content-items`, `files`, `text-status`) считается достаточной базой для первого UI.
- Простой текстовый поиск входит в MVP, но расширенные фильтры и сложный faceted search остаются вне рамок этого feature.
- Каталог и detail view в MVP доступны анонимно; аутентификация откладывается до feature с персональными функциями.
- Download исходных файлов входит в MVP detail page, но встроенная кнопка `Read` остаётся частью следующего reader feature.
- Для списка каталога используется обычная server-backed пагинация, а не infinite scroll.
- Полноценный reader, bookmarks и semantic search UI остаются вне рамок этого feature.
- MVP frontend может быть реализован как простой список и detail view без сложной клиентской state-машины.
- Первой целевой средой является локальная dev-среда разработчика, а не production deployment.

## Evolution for Conversational Core (added 2026-06)

This (Implemented) provides the metadata catalog as entry point and "readiness for reading and AI". In new vision, catalog is a **supporting surface/tool** for the companion (e.g., AI suggests "find similar in catalog" or "show this in global metadata view").

**Minor alignment:**
- Reposition: Catalog as tool the companion can use/invoke for discovery (metadata search), with handoff to chat for deep/personal.
- Add integration: From chat, actions to catalog (e.g., "search catalog for X"); from catalog, "discuss with AI" or save to personal + chat context.
- Deps: 022, /ai-companion-ux, /frontend-evolution.
- Keep metadata focus — it enables companion without full-text scale issues.
- Evolutionary: Existing UI can stay, but make discoverable/invokable from chat as secondary.

Similar for other catalog/ingestion specs (001 etc.): they support KB prep for the companion per /knowledge-prep; reframe usage as feeding the AI's knowledge base.
