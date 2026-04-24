# Feature Specification: Reader In-Book Search

**Feature Branch**: `[019-reader-in-book-search]`  
**Created**: 2026-04-23  
**Status**: Draft  
**Input**: User description: "Добавить следующий vertical slice reader-а: поиск внутри текущей открытой книги или документа с calm/content-first UX, совместимый с существующей continuity foundation и page-first reading model."

## Clarifications

### Session 2026-04-23

- Q: Какой jump affordance обязателен в первой версии reader search? → A: Компактный scrollable список всех совпадений с коротким текстовым контекстом и прямым переходом по клику.
- Q: Что делает reader, когда новый query даёт совпадения? → A: Reader автоматически переходит к первому совпадению и делает его active match.
- Q: Когда reader запускает поиск по введённому query? → A: Только по явному действию пользователя — `Enter` или кнопка поиска.
- Q: Как reader обрабатывает совпадения в rich-text, если фраза разбита inline markup? → A: Reader матчится по нормализованному reader-visible тексту внутри одного абзаца или блока, даже если фраза разбита inline markup, но не обязан матчить через границы разных абзацев или разделов.
- Q: Что происходит, если пользователь закрывает search UI без очистки query? → A: Search chrome и highlights скрываются, но последний submitted query, results и active match сохраняются в рамках текущей session.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Найти нужное место внутри текущей книги (Priority: P1)

Читатель, уже находящийся внутри книги или документа, хочет быстро проверить, встречается ли нужное слово или фраза в текущем тексте, не выходя из reader-а и не теряя reading context.

**Why this priority**: Это самый прямой и высокий по ROI reader utility gap после page-first foundation. Без этого reader остаётся слабее привычных reading tools даже при сильной continuity architecture.

**Independent Test**: Можно открыть текущую книгу, ввести запрос в reader search field и убедиться, что reader показывает наличие или отсутствие совпадений, общее число совпадений и сохраняет спокойный reading UX.

**Acceptance Scenarios**:

1. **Given** пользователь читает текущую книгу в reader-е, **When** он подтверждает запрос через `Enter` или кнопку поиска и запрос присутствует в тексте, **Then** reader показывает общее количество совпадений внутри текущей книги, автоматически переводит пользователя к первому совпадению и сохраняет его внутри reading flow.
2. **Given** пользователь читает текущую книгу в normal или zen mode, **When** он вводит запрос, которого нет в тексте, **Then** reader показывает спокойное zero-results состояние и не меняет текущую reading position.
3. **Given** текущая книга открыта на plain-text или rich-text reading surface, **When** пользователь выполняет поиск, **Then** reader поддерживает одинаково понятный базовый search flow на обеих supported surface-моделях и в rich-text корректно находит фразы, разбитые inline markup внутри одного абзаца или блока.

---

### User Story 2 - Перемещаться между найденными совпадениями (Priority: P1)

Читатель хочет не просто узнать, что слово встречается в книге, а быстро переходить между совпадениями, видеть активное совпадение и при необходимости прыгать сразу к выбранному результату.

**Why this priority**: Match count без навигации даёт слабую ценность. Основная польза in-book search появляется тогда, когда reader позволяет быстро пройти все релевантные места и выбрать нужный фрагмент.

**Independent Test**: Можно выполнить поиск по слову с несколькими совпадениями, пройтись по `next/previous`, затем выбрать конкретный результат и убедиться, что reader переводит пользователя к нужному месту и показывает активное совпадение.

**Acceptance Scenarios**:

1. **Given** запрос дал несколько совпадений, **When** пользователь нажимает `next match` или `previous match`, **Then** reader переводит его к следующему или предыдущему совпадению и обновляет индикатор активного совпадения.
2. **Given** запрос дал несколько совпадений, **When** пользователь выбирает конкретный результат из компактного scrollable списка всех совпадений, **Then** reader переводит его сразу к выбранному совпадению.
3. **Given** пользователь перешёл к совпадению, **When** reader показывает найденный фрагмент, **Then** активное совпадение визуально выделено достаточно ясно, чтобы пользователь сразу понял текущее search focus.

---

### User Story 3 - Искать, не ломая continuity и спокойный reader UX (Priority: P2)

Читатель хочет, чтобы поиск ощущался как тихое расширение уже существующего reader foundation: запрос сохраняется в пределах текущей reading session, работает в normal и zen mode и не ломает selection, saved places и continuity.

**Why this priority**: Главная ценность текущего reader-а уже построена на continuity-safe reading model. Новый utility-срез не должен превращать reader в noisy search dashboard или повреждать уже работающие сценарии.

**Independent Test**: Можно выполнить поиск, переключиться между normal и zen mode, выделить текст, сохранить место и очистить поиск, проверив, что query/session state ведут себя предсказуемо, а core reading flows не деградируют.

**Acceptance Scenarios**:

1. **Given** пользователь выполнил поиск в текущей книге, **When** он переключается между normal и zen mode в пределах той же reading session, **Then** query, match count и активное совпадение остаются доступными и логически согласованными.
2. **Given** поиск активен, **When** пользователь выделяет текст или использует saved places, **Then** reader сохраняет совместимость с этими действиями и search state не ломает существующие interaction flows.
3. **Given** пользователь очищает запрос, **When** reader возвращается к обычному reading state, **Then** transient search highlighting и search navigation UI исчезают без потери корректной current reading position.
4. **Given** пользователь закрывает search UI без очистки query, **When** он остаётся в той же reading session, **Then** reader скрывает search chrome и highlights, но сохраняет последний submitted query, results и active match для быстрого повторного открытия поиска.

### Edge Cases

- Что происходит, если пользователь вводит пустой запрос, только пробелы или очень короткий query?
- Как должен вести себя reader, если совпадений нет вообще?
- Как должен вести себя reader, если совпадений очень много и они плотно расположены в одном фрагменте текста?
- Что происходит, если активное совпадение находится в начале или конце книги, и пользователь нажимает `previous` или `next` ещё раз?
- Как должен вести себя search state, если пользователь меняет mode, размер окна, масштаб чтения или иным образом вызывает reflow во время активного поиска?
- Что происходит, если пользователь запускает поиск во время активного text selection или сразу после него?
- Как reader должен обрабатывать совпадения в rich-text surface, если визуально непрерывная фраза разбита markup-структурой?
- Что происходит, если пользователь уже ушёл на найденный фрагмент, а затем очищает поиск: какая reading position считается текущей и canonical?

## Product Decisions for First Slice

- Поиск в первой версии является **буквальным, case-insensitive и whitespace-normalized** по reader-visible тексту текущей книги.
- Для rich-text поиск в первой версии выполняется по **нормализованному reader-visible тексту внутри одного абзаца или блока**, включая совпадения через inline markup-границы, но без обязательной поддержки совпадений через границы разных абзацев или разделов.
- Search state является **session-scoped и book-scoped**: он сохраняется внутри текущей reading session для открытой книги, но не становится долгоживущей persisted backend-настройкой.
- Навигация по совпадениям в первой версии **не делает silent wrap-around**: на первом и последнем совпадении reader должен явно показывать boundary state.
- Первая версия поиска включает **компактный scrollable список всех совпадений** с коротким текстовым контекстом и прямым jump-to-result действием; `previous`/`next` остаются дополнительной навигацией.
- Если новый query даёт совпадения, reader **автоматически переходит к первому совпадению** и делает его active match без дополнительного подтверждающего действия.
- Поиск в первой версии выполняется **только по явному действию пользователя** — `Enter` или кнопка поиска; live-search и debounce-search откладываются.
- Закрытие search UI без очистки query **скрывает chrome и highlights, но сохраняет последний submitted query, results и active match** в пределах текущей reading session.
- Search chrome должен оставаться **compact and calm**: поиск расширяет reader, но не превращает его в отдельный dashboard или тяжелую панель аналитики.
- Если пользователь уже перешёл к найденному месту, то это место становится текущим reading context; очистка поиска убирает transient search UI, но не пытается «телепортировать» пользователя обратно к pre-search позиции автоматически.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Reader MUST поддерживать поиск только внутри текущей открытой книги или документа и не расширять первый slice до межкнижного или библиотечного поиска.
- **FR-002**: Reader MUST предоставлять search field внутри reader UX, не заставляя пользователя покидать текущую reading surface ради поиска.
- **FR-003**: Первый slice MUST работать на обеих supported reading surface-моделях: plain-text и rich-text.
- **FR-004**: Reader MUST выполнять буквальный, case-insensitive и whitespace-normalized пользовательский поиск по reader-visible тексту текущей книги и возвращать общее количество найденных совпадений.
- **FR-004A**: Reader MUST запускать поиск только по явному действию пользователя (`Enter` или кнопка поиска), а не на каждый ввод символа в первой версии.
- **FR-004B**: На rich-text surface reader MUST матчить запрос по нормализованному reader-visible тексту внутри одного абзаца или блока, включая случаи, где фраза разбита inline markup-элементами, и MUST NOT требовать cross-paragraph или cross-section matching в первой версии.
- **FR-005**: Reader MUST показывать match count и текущий активный match position в понятной компактной форме.
- **FR-006**: Reader MUST поддерживать переход к следующему и предыдущему совпадению внутри текущего результата поиска.
- **FR-007**: Reader MUST позволять пользователю перейти сразу к выбранному совпадению через компактный scrollable список всех совпадений внутри текущего result set.
- **FR-008**: Каждый результат в списке совпадений MUST содержать достаточно короткого соседнего текстового контекста, чтобы пользователь мог отличить одно совпадение от другого и понять, куда он перейдёт.
- **FR-009**: Reader MUST визуально выделять активное совпадение на reading surface достаточно ясно, чтобы пользователь мог быстро восстановить контекст чтения.
- **FR-010**: Search query, match count и активное совпадение MUST сохраняться в пределах текущей reading session для той же открытой книги, включая переключение между normal и zen mode.
- **FR-011**: Search state MUST быть ограничен текущей открытой книгой и MUST NOT становиться глобальным persisted пользовательским состоянием в первой версии.
- **FR-012**: Reader MUST одинаково понятно поддерживать search flow в normal mode и zen mode, не ломая calm/content-first характер этих режимов.
- **FR-013**: Canonical locator и continuity model MUST оставаться источником истины для reading position; search navigation не должна подменять их собственной persisted truth-моделью.
- **FR-014**: Search MUST оставаться совместимым с current page-first reading model, включая current page, section/book progress и mode switching semantics.
- **FR-015**: Search MUST не ломать selection popover, saved places и annotations-ready direction существующего reader-а.
- **FR-016**: Clearing search MUST удалять transient search state и highlighting без повреждения уже достигнутой текущей reading position.
- **FR-016A**: Closing search UI without clearing query MUST скрывать search chrome и highlighting, но MUST сохранять последний submitted query, result set и active match в пределах текущей reading session, чтобы пользователь мог быстро вернуть search context без повторного ввода.
- **FR-017**: Пустой запрос, запрос только из пробельных символов и эквивалентные им значения MUST переводить reader в idle search state без шумных ошибок и ложных zero-results сообщений.
- **FR-018**: Обновление query MUST сбрасывать активное совпадение на первое релевантное совпадение нового результата, автоматически навигировать к нему, если результаты существуют, и убирать stale highlighting от предыдущего запроса.
- **FR-019**: На первом и последнем совпадении reader MUST явно показывать boundary state и MUST NOT делать silent wrap-around в первой версии.
- **FR-020**: Search UI MUST оставаться компактным и calm/content-first, не превращая reader в noisy search dashboard или analytics-heavy workspace.
- **FR-021**: Reflow, вызванный сменой режима, изменением typography preferences или изменением viewport, MUST сохранять query и корректно пересчитывать match targeting без неоднозначного stale state.
- **FR-022**: Первый slice MUST опираться на существующий reader foundation и не требовать дорогого backend rewrite как условия запуска базового in-book search.

### Key Entities *(include if feature involves data)*

- **Reader Search Session**: Временное search state-состояние, привязанное к текущей открытой книге и текущей reading session; включает query, число совпадений, активное совпадение и выбранный результат.
- **Match Result**: Конкретное совпадение поискового запроса в текущем тексте с достаточным контекстом для навигации и выбора.
- **Active Match**: Текущее совпадение, на которое reader навигировал пользователя и которое должно быть визуально выделено как search focus.
- **Canonical Reader Locator**: Уже существующая continuity position model, которая остаётся источником истины при переходах к совпадениям и после них.
- **Reader Search Chrome**: Компактный слой reader UI, в котором размещаются search field, match count и navigation affordances без утраты content-first характера интерфейса.

### Out of Scope for First Slice

- Regex search.
- Fuzzy search.
- Morphology or lemmatization.
- Cross-book search from reader.
- Advanced analytics UI or search-heavy operator overlays.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Читатель может понять, есть ли нужное слово или фраза в текущей книге, и увидеть общее число совпадений менее чем за 10 секунд после открытия search field.
- **SC-002**: Для запроса с несколькими совпадениями читатель может перейти к следующему, предыдущему или заранее выбранному совпадению не более чем за 2 явных navigation actions после получения результатов.
- **SC-003**: В проверенных happy-path сценариях переключение между normal и zen mode во время активного поиска сохраняет query и возможность продолжить навигацию по совпадениям в пределах той же reading session.
- **SC-004**: Regression validation подтверждает отсутствие критических поломок в continuity, saved places, text selection/popover behavior и section/book progress после использования in-book search.
- **SC-005**: После очистки поиска reader возвращается к calm reading state без stale highlighting, неоднозначного match status или ощущения вторичного search dashboard.
- **SC-006**: На первом и последнем совпадении пользователь получает предсказуемое boundary behavior без silent wrap-around и без потери понимания, где он находится в result set.
- **SC-007**: При изменении query пользователь видит только актуальные результаты нового запроса и не наблюдает stale highlights или stale active-match state от предыдущего запроса.

## Assumptions

- Первый slice ограничен текущей открытой книгой или документом и не меняет границу между reading utility и глобальным catalog/personal search.
- Базовое search-поведение по умолчанию является буквальным и case-insensitive; более сложные режимы поиска откладываются в follow-up инициативы.
- Query persistence относится только к текущей reading session текущей книги и не становится долгоживущей глобальной пользовательской настройкой.
- Уже существующая continuity foundation достаточна для того, чтобы search оставался transient utility-layer поверх reading position, а не новым persisted navigation source.
- Первый slice может использовать уже доступный пользователю текст текущей книги и не зависит от дорогостоящей перестройки backend contracts ради запуска базового сценария.
