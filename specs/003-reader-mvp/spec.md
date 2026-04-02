# Feature Specification: Reader MVP

**Feature Branch**: `[003-reader-mvp]`  
**Created**: 2026-04-01  
**Status**: Implemented  
**Input**: User description: "Каталог должен доводить пользователя до чтения: запись каталога нужно открыть в браузере, подобрать подходящий reader type и отдать базовое readable представление материала."

## Validation Notes

- Backend reader contract checks pass via `uv run pytest tests/test_content_items_api.py tests/test_reader_api.py`.
- Frontend reader smoke/integration coverage passes via `npm run test` in `frontend/`.
- Frontend type validation and production build pass via `npm run typecheck` and `npm run build` in `frontend/`.
- Reader route is now wired from the catalog detail page through a `Читать` action to `/items/[id]/read`.
- Manual browser smoke against a populated local stack is still recommended as the final human verification step for real ingested `fb2` / `epub` samples.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Открытие материала на чтение (Priority: P1)

Пользователь открывает запись каталога и переходит в режим чтения, не скачивая исходный файл вручную.

**Why this priority**: Без browser reader каталог остаётся витриной, а не полноценным библиотечным продуктом.

**Independent Test**: Можно выбрать один text-capable материал, открыть его из UI и получить readable output без реализации продвинутой навигации.

**Acceptance Scenarios**:

1. **Given** материал имеет reader-capable представление, **When** пользователь нажимает "Читать", **Then** система открывает browser reader с содержимым материала.
2. **Given** material доступен только в plain text fallback, **When** пользователь открывает reader, **Then** он всё равно получает читаемое представление вместо отказа.

---

### User Story 2 - Корректный выбор reader type (Priority: P1)

Система определяет подходящий способ отображения для формата контента и сообщает UI, как именно его открыть.

**Why this priority**: UI не должен угадывать логику форматов; backend должен давать ясный reader contract.

**Independent Test**: Достаточно проверить API reader descriptor на `fb2`, `epub` и plain text content, не затрагивая всю навигацию по главам.

**Acceptance Scenarios**:

1. **Given** запись с `fb2` или `epub`, **When** UI запрашивает reader descriptor, **Then** он получает достаточные данные для выбора базового browser reader.
2. **Given** запись, у которой нет богатого format-specific reader, **When** UI запрашивает descriptor, **Then** система возвращает рабочий fallback path.

---

### User Story 3 - Использование persisted text layer (Priority: P2)

Reader использует уже сохранённые текстовые артефакты и зачатки навигации, а не строит всё каждый раз из исходного файла на лету.

**Why this priority**: Это связывает чтение с ingestion pipeline и подготавливает почву для reader prep, цитирования и AI-функций.

**Independent Test**: На тестовом материале можно отдельно проверить, что reader endpoint опирается на `content_texts` и связанные persisted данные.

**Acceptance Scenarios**:

1. **Given** для материала уже сохранён `content_text`, **When** пользователь открывает reader, **Then** отображение строится на persisted text layer.
2. **Given** persisted text ещё не готов, **When** пользователь открывает материал, **Then** система честно показывает fallback или недоступность reader capability.

### Edge Cases

- Что происходит, если у записи есть исходный файл, но нет извлечённого текста?
- Как reader ведёт себя на очень больших текстах или длинных аннотациях?
- Что возвращать UI, если формат известен, но reader preparation ещё не завершён?
- Как отображать материалы с несколькими файлами разных форматов для одной записи?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST предоставить reader descriptor или эквивалентный контракт, достаточный для выбора UI-режима чтения.
- **FR-002**: Пользователь MUST иметь возможность открыть хотя бы `fb2` и `epub` материалы в базовом browser reader.
- **FR-003**: Система MUST поддерживать fallback reader для plain text content.
- **FR-004**: Reader MUST использовать persisted text layer, когда он доступен, а не только прямой доступ к исходному файлу.
- **FR-005**: Система MUST явно сообщать о недоступности или неполной готовности reader capability, если материал ещё не подготовлен.
- **FR-006**: API reader endpoint MUST быть пригоден для последующего расширения главами, секциями и локаторами.
- **FR-007**: MVP reader SHOULD давать readable output даже без production-grade типографики и богатой навигации.
- **FR-008**: Для reader endpoints MUST существовать backend integration tests как минимум для happy path и fallback path.

### Key Entities *(include if feature involves data)*

- **Reader Descriptor**: Контракт, описывающий, как UI должен открыть материал.
- **Content Text**: Persisted текстовое представление материала, пригодное для чтения.
- **Text Chunk / Locator Seed**: Промежуточные текстовые сегменты, на основе которых можно эволюционно строить навигацию.
- **Reader Session View**: UI-представление материала, которое получает пользователь в браузере.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Пользователь может открыть как минимум один `fb2` и один `epub` материал в браузере без скачивания файла вручную.
- **SC-002**: Для text-capable материалов reader выдаёт читаемое представление с опорой на persisted text layer.
- **SC-003**: Fallback path существует и позволяет открыть plain text content, даже если format-specific reader ещё упрощён.
- **SC-004**: Reader contract подтверждён автоматическими backend tests и ручной smoke-проверкой в UI.

## Assumptions

- `content_texts` и `text_chunks` уже являются достаточной стартовой базой для MVP reader.
- Production-grade рендеринг PDF, annotations и sync прогресса остаются вне рамок этого feature.
- Reader preparation со временем станет отдельной persisted stage и может быть вынесен в `worker/`.
- Catalog frontend MVP будет реализован раньше или параллельно, чтобы reader был откуда вызывать.
