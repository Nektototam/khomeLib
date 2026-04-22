# Feature Specification: Reader Page-First UX

**Feature Branch**: `[018-reader-page-first-ux]`  
**Created**: 2026-04-22  
**Status**: Draft  
**Input**: User description: "Перевести ридер, включая zen mode, к page-first reading UX: прокрутка должна сохраниться, но основным способом перемещения должно стать листание страниц, с современным UX в духе Kindle/обычных читалок."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Листание как основной способ чтения в zen mode (Priority: P1)

Читатель открывает книгу в zen mode и перемещается по тексту в первую очередь страницами, а не длинной непрерывной прокруткой.

**Why this priority**: Именно zen mode должен первым стать спокойным, ритмичным, book-like режимом чтения. Это самый естественный entrypoint для page-first UX.

**Independent Test**: Можно открыть reader в zen mode и убедиться, что `next/prev page` работают через клавиатуру и UI-контролы, а позиция и прогресс при этом сохраняются корректно.

**Acceptance Scenarios**:

1. **Given** пользователь находится в zen mode, **When** он нажимает `→`, `Space`, `PageDown` или правую click/tap-зону, **Then** reader переводит его на следующую страницу.
2. **Given** пользователь находится в zen mode, **When** он нажимает `←`, `Shift+Space`, `PageUp` или левую click/tap-зону, **Then** reader переводит его на предыдущую страницу.
3. **Given** пользователь листает страницы в zen mode, **When** он закрывает и снова открывает книгу, **Then** reader восстанавливает его на ожидаемое место без деградации continuity semantics.

---

### User Story 2 - Гибридный page-first UX в обычном reader mode (Priority: P1)

В обычном reader mode пользователь по умолчанию получает page-first affordances, но не теряет привычную прокрутку как fallback для исследования и точной доводки позиции.

**Why this priority**: Обычный reader mode должен оставаться более гибким и исследовательским, чем zen mode, но при этом перестать быть чисто scroll-first.

**Independent Test**: Можно открыть обычный reader, перейти на несколько страниц вперёд и назад, затем немного прокрутить текст вручную и убедиться, что page indicator, progress и current place остаются согласованными.

**Acceptance Scenarios**:

1. **Given** пользователь читает книгу в обычном режиме, **When** он использует page controls или keyboard shortcuts, **Then** reader переводит его по page boundaries без потери текущего place/progress.
2. **Given** пользователь после page navigation делает обычную прокрутку, **When** scrolling завершается, **Then** reader обновляет текущую страницу и прогресс без ложных reset-эффектов.
3. **Given** пользователь переключается между обычным и zen mode, **When** у него уже есть вычисленная page position, **Then** она остаётся логически согласованной между режимами.

---

### User Story 3 - Ясный reading status и современные navigation affordances (Priority: P2)

Во время чтения пользователь видит компактный статус чтения и использует предсказуемые современные способы навигации, характерные для обычных читалок.

**Why this priority**: Page-first UX работает только тогда, когда user-facing сигналы страницы, прогресса и способа перехода ясно читаются без перегруженного UI.

**Independent Test**: Можно проверить, что в обоих режимах есть понятные page/progress labels и современные controls, не превращающие reader в operator dashboard.

**Acceptance Scenarios**:

1. **Given** пользователь читает книгу в любом режиме, **When** он смотрит на reader chrome, **Then** он видит как минимум текущую страницу, общее число страниц и процент прогресса.
2. **Given** пользователь впервые открывает page-first reader, **When** ему нужно понять как перелистывать текст, **Then** доступные keyboard/tap affordances читаются без отдельной документации.
3. **Given** экран маленький или пользователь работает touch-устройством, **When** он читает в page-first UX, **Then** reader сохраняет удобные next/prev gestures без избыточной служебной панели.

### Edge Cases

- Что делать, если размер контейнера, font scale или ширина окна изменились и viewport page map нужно пересчитать на лету?
- Как вести себя, если пользователь быстро чередует page navigation и свободную прокрутку?
- Как синхронизировать page-first UX для `text/html` и `text/plain`, не ломая selection, saved places и resume locator?
- Как поступать, если текущий saved locator указывает на paragraph/anchor, но после reflow exact viewport page изменилась?
- Как вести себя в touch-сценариях, где вертикальный scroll gesture и horizontal page gesture могут конфликтовать?
- Как не превращать page-first UX в жёсткую paginated-layout систему, хрупкую для сложного HTML?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Reader MUST поддерживать page-first navigation как primary interaction layer поверх существующего continuous document model.
- **FR-002**: Zen mode MUST стать page-first по умолчанию, сохраняя scroll только как secondary fallback, если он всё ещё доступен.
- **FR-003**: Обычный reader mode MUST поддерживать page navigation как first-class affordance, не отказываясь полностью от прокрутки.
- **FR-004**: Система MUST продолжать использовать canonical persisted locator (`paragraph`, `char_offset`, `chunk/page offset`) как source of truth для continuity, а не raw viewport page number.
- **FR-005**: Reader MUST вычислять runtime page boundaries для текущего viewport и использовать их для `next/prev page` переходов.
- **FR-006**: Reader MUST поддерживать keyboard navigation как минимум для `ArrowLeft`, `ArrowRight`, `PageUp`, `PageDown`, `Space`, `Shift+Space`, а в zen mode сохранять `Escape` для выхода.
- **FR-007**: Reader SHOULD поддерживать click/tap navigation zones для `next/prev page`, особенно в zen mode.
- **FR-008**: Reader MUST показывать компактный reading status, включающий как минимум `Страница X из Y` и текущий прогресс.
- **FR-009**: Переключение между zen и обычным режимом MUST сохранять логически согласованную reading position и не сбрасывать continuity state.
- **FR-010**: Page-first UX MUST оставаться совместимым с saved places, selection popover, resume behavior и текущим reader-state persistence.
- **FR-011**: Реализация MUST избегать полной замены движка на жёсткую DOM-pagination систему, если тот же UX можно дать через page-navigation layer поверх scroll container.
- **FR-012**: Frontend MUST иметь автоматические regression tests для keyboard navigation, page/progress rendering, mode switching и continuity-safe page restore.

### Key Entities *(include if feature involves data)*

- **Canonical Reader Locator**: Persisted position model на основе paragraph/char/chunk semantics, независимая от конкретного viewport.
- **Viewport Page Map**: Runtime representation page boundaries для текущего контейнера, font scale и layout state.
- **Page Navigation Action**: Команда `next/prev page`, применяемая поверх текущего viewport page map.
- **Reading Status Line**: Компактный UI-блок со страницей, прогрессом и при необходимости chapter/context hint.
- **Mode-Specific Navigation Profile**: Различие между более строгим page-first zen mode и гибридным normal mode.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: В zen mode пользователь может пройти книгу page-by-page через keyboard и pointer/tap affordances без необходимости использовать длинную непрерывную прокрутку как основной способ чтения.
- **SC-002**: В обычном режиме page navigation и scroll fallback остаются согласованными: текущая страница, прогресс и current place не расходятся после смешанного использования.
- **SC-003**: Переключение между режимами не приводит к заметной потере позиции и не ломает already-persisted resume flow.
- **SC-004**: Автотесты подтверждают page navigation, page/progress UI, continuity-safe restore и отсутствие регрессий в saved places / selection behavior.
- **SC-005**: UX остаётся calm/content-first и не превращает reader в перегруженную control panel.

## Assumptions

- Уже существующие `paragraph_index`, `char_offset`, `chunk_offset` и `chunk_limit` достаточны как persistence substrate для page-first UX и не требуют новой backend storage model.
- На первом этапе реализация будет строиться как page-navigation layer поверх scroll container, а не как полноценная paginated rendering engine.
- Визуальные page numbers останутся semi-canonical reader pages: достаточно стабильными для continuity и UX, но не обязаны быть идентичны физическим экранам при каждом reflow.
- Следующие enhancements вроде `time left`, нижней status line, richer gestures и reader settings panel могут быть отдельными follow-up задачами после базового page-first navigation slice.
- PDF-grade pagination и сложные format-specific rendering engines остаются вне scope этой фичи.
