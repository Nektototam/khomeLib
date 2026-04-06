# Feature Specification: Reader Continuity

**Feature Branch**: `[013-reader-continuity]`  
**Created**: 2026-04-06  
**Status**: Draft  
**Input**: User description: "Сделать `reader continuity: resume and current reading context` первым reader workspace slice, чтобы пользователь надёжно возвращался к книге и продолжал чтение с понятным личным контекстом."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Возврат к книге с правильного места (Priority: P1)

Аутентифицированный читатель возвращается к уже открытой книге и продолжает чтение с последнего meaningful места вместо холодного старта с дефолтной позиции.

**Why this priority**: Это минимальная продуктовая истина personal reader workspace. Пока продукт не умеет надёжно возвращать пользователя к книге, reader остаётся просто browser-view поверх текста.

**Independent Test**: Можно полностью протестировать через сохранение reader state, повторное открытие той же книги и проверку, что resume использует уже сохранённый meaningful locator вместо нового дефолтного состояния.

**Acceptance Scenarios**:

1. **Given** пользователь уже читал книгу и у неё сохранён meaningful reader state, **When** пользователь снова открывает reader, **Then** система восстанавливает именно сохранённое место чтения.
2. **Given** пользователь ранее открыл книгу, но новый вход не содержит реального прогресса, **When** reader инициализируется повторно, **Then** слабый default state не затирает более ценный сохранённый locator.

---

### User Story 2 - Ясный current reading context на пользовательских поверхностях (Priority: P1)

Пользователь видит не только факт наличия истории, но и компактный текущий контекст чтения: что он читает, где остановился и как продолжить одним очевидным действием.

**Why this priority**: Continuity должна быть не только в persistence-слое, но и в интерфейсе. Без этого данные есть, а ощущение личного рабочего пространства — нет.

**Independent Test**: Можно протестировать независимо через `/me` и/или reader surface: при наличии сохранённого state пользователь получает явный resume CTA и краткий current-context summary.

**Acceptance Scenarios**:

1. **Given** у пользователя есть активная книга с незавершённым прогрессом, **When** он открывает личный reader hub или reader surface, **Then** он видит очевидное действие `Продолжить чтение` и краткий контекст чтения.
2. **Given** у пользователя ещё нет сохранённого reader state, **When** он открывает личный hub или reader впервые, **Then** интерфейс показывает корректный first-open / empty-state без ложного continuity-контекста.

---

### User Story 3 - Надёжная semantics reader state для будущих reader-фич (Priority: P2)

Сохранённый reader state становится достаточно надёжным, чтобы на него можно было безопасно опираться в следующих slice-ах — `zen mode`, annotations и refined history.

**Why this priority**: Если continuity semantics шаткая, следующие reader-фичи будут либо дублировать state-логику, либо работать на недостоверных сигналах.

**Independent Test**: Можно протестировать через backend API и frontend integration: state не деградирует при повторных открытиях, корректно отражается в personal context и остаётся user-scoped.

**Acceptance Scenarios**:

1. **Given** у пользователя сохранён reader state для нескольких книг, **When** система формирует personal context, **Then** `continue_reading` и `recently_opened` отражают актуальные continuity-сигналы без смешения между пользователями.
2. **Given** saved locator больше не может быть применён напрямую, **When** пользователь открывает книгу, **Then** система использует безопасный fallback и не ломает resume flow.

---

### Edge Cases

- Что происходит, если книга открывается впервые и сохранённого reader state ещё нет?
- Что происходит, если saved locator указывает на больше несуществующий chapter/anchor/paragraph/chunk?
- Как вести себя, если книга уже считалась открытой, но прогресс по ней всё ещё `0%`?
- Что считать meaningful state для разных режимов чтения: `fb2-html`, `epub-html`, `plain-text`, chunked reader?
- Как система должна вести себя для книги, прогресс по которой уже достиг `100%`, но пользователь возвращается к ней снова?
- Как избежать утечки continuity-сигналов между двумя пользователями одного и того же экземпляра системы?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Система MUST сохранять и извлекать user-scoped reader state для каждой пары `user + content item`.
- **FR-002**: При повторном открытии книги система MUST предпочитать ранее сохранённый meaningful locator дефолтному стартовому locator.
- **FR-003**: Система MUST не ухудшать уже сохранённый meaningful reader state слабым default-state update без реального прогресса или явного пользовательского перемещения.
- **FR-004**: Reader UI MUST предоставлять по крайней мере один очевидный resume-reading action на выбранной MVP-поверхности.
- **FR-005**: Reader continuity UX MUST показывать компактный current reading context, включающий как минимум признаки последней активности и текущего прогресса.
- **FR-006**: Система MUST корректно обрабатывать first-open сценарий, когда сохранённого state ещё нет, без ложного восстановления позиции.
- **FR-007**: Система MUST сохранять continuity semantics совместимой с текущими reader режимами, включая HTML reader, plain-text fallback и chunked reader paths, где они уже существуют.
- **FR-008**: Personal context MUST продолжать быть строго user-scoped и не показывать continuity state другого пользователя.
- **FR-009**: При невозможности применить сохранённый locator система MUST использовать безопасный fallback, не ломая открытие книги.
- **FR-010**: Backend и frontend MUST иметь автоматические тесты для first-open path, resume path и анти-регрессии против accidental state reset.
- **FR-011**: UI continuity surfaces SHOULD объяснять состояние чтения компактно и без тяжёлого служебного текста.
- **FR-012**: Фича MUST оставлять чистые extension points для последующих slice-ов `zen mode`, annotations и refined history, не реализуя их полностью в этом feature.

### Key Entities *(include if feature involves data)*

- **Reader State**: Персональный persisted state пользователя для конкретной книги, включающий locator, progress, timestamps, open count и view preferences.
- **Meaningful Locator**: Нормализованное представление позиции чтения, пригодное для resume в конкретном reader mode.
- **Current Reading Context**: Компактное пользовательское summary текущего reading state, пригодное для отображения в reader и personal hub.
- **Continue Reading Entry**: Элемент personal context, представляющий активную незавершённую книгу и позволяющий продолжить чтение одним действием.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Пользователь может повторно открыть ранее начатую книгу и продолжить чтение с ожидаемого места без ручного поиска позиции.
- **SC-002**: Повторное открытие reader больше не приводит к ложному reset-эффекту, когда сохранённый continuity state деградирует до дефолтной стартовой точки.
- **SC-003**: На хотя бы одной основной пользовательской поверхности (`/me` и/или reader surface) присутствует явный `Продолжить чтение` flow с кратким контекстом.
- **SC-004**: Автотесты подтверждают first-open path, resume path и user-isolation continuity data.
- **SC-005**: Slice создаёт надёжную основу для follow-up работ по `zen mode`, annotations и richer history без повторного проектирования continuity storage.

## Assumptions

- Существующие endpoints `/api/v1/me/context` и `/api/v1/me/content-items/{id}/reader-state` будут переиспользованы, а не заменены новой continuity-specific API surface.
- Текущая модель `UserReaderState` уже достаточна как стартовый persistence substrate; основной объём работы лежит в semantics и UX.
- Аннотации, highlights, bookmarks и zen mode остаются за пределами этого feature и будут отдельными slice-ами поверх continuity.
- Полноценное multi-device conflict resolution не входит в scope этой версии, если не потребуется для базового resume flow.
- Reader continuity должен быть совместим с уже существующими reader-capable материалами и не должен требовать переработки ingestion pipeline.
