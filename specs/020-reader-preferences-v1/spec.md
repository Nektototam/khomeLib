# Feature Specification: Reader Preferences v1

**Feature Branch**: `[020-reader-preferences-v1]`  
**Created**: 2026-04-24  
**Status**: Implemented  
**Input**: User description: "Создать следующий reader slice: Reader preferences v1 для calm/content-first reader с темами, типографикой, persisted preferences и coherence между normal и zen mode без нарушения canonical locator и continuity semantics."

## Clarifications

### Session 2026-04-24

- Q: Что должно побеждать при повторном открытии книги — глобальный последний профиль пользователя или payload, уже сохранённый у этой конкретной книги? → A: Payload текущей книги побеждает; если его нет, reader использует latest user-scoped defaults.
- Q: Когда изменение preferences считается сохранённым в v1? → A: Сразу при каждом изменении control, без отдельной кнопки `Save` / `Apply`.
- Q: Что должно переживать preference change во время активных reader flows? → A: Активный search query/current match и saved places state сохраняются; selection popover допустимо закрывать, если после reflow его геометрия уже недостоверна.
- Q: Как трактовать риск плохих сочетаний theme/typography в v1? → A: Все разрешённые сочетания должны быть curated и readable by construction; warning/reset/auto-correction UX не входят в v1.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Быстро настроить комфорт чтения (Priority: P1)

Читатель открывает книгу и хочет за несколько секунд сделать текст удобным именно для себя: выбрать тему, семейство шрифта, общий размер текста, плотность строк и ширину контента — без выхода из текущего reading flow и без ощущения тяжёлой панели настроек.

**Why this priority**: Это ближайший product gain после page-first UX и in-book search. Пока reader не позволяет быстро подстроить комфорт чтения, даже сильные continuity и navigation slices не дают полного ощущения «моей читалки».

**Independent Test**: Можно открыть любую книгу, изменить несколько reader preferences подряд и убедиться, что reading surface заметно меняется сразу, а текущая позиция чтения и рабочий контекст не сбрасываются.

**Acceptance Scenarios**:

1. **Given** пользователь уже читает книгу в reader, **When** он открывает настройки чтения и меняет тему, семейство шрифта или общий размер текста, **Then** reader сразу применяет новое presentation state к текущему тексту без выхода из книги и без сброса текущей позиции.
2. **Given** пользователь читает длинный текст, **When** он меняет line-height или content width, **Then** reader заметно меняет комфорт чтения, но сохраняет текущий reading context и не возвращает пользователя к холодному старту.
3. **Given** пользователь хочет быстро улучшить читаемость, **When** он взаимодействует с preferences v1, **Then** настройки остаются компактными, понятными и не превращают reader в перегруженный cockpit.

---

### User Story 2 - Вернуться к своим настройкам в следующую сессию (Priority: P1)

Читатель хочет, чтобы один раз выбранные reader preferences оставались его личной базовой средой чтения и автоматически восстанавливались при следующем открытии reader-а.

**Why this priority**: Persistence — обязательная часть ценности preferences slice. Без неё настройки ощущаются как временный demo-effect, а не как настоящая personal reading environment.

**Independent Test**: Можно изменить несколько reader preferences, закрыть книгу или завершить сессию, затем вернуться в reader и проверить, что прежние значения восстановились без ручной перенастройки.

**Acceptance Scenarios**:

1. **Given** пользователь изменил reader preferences и завершил текущую reading session, **When** он позже снова открывает reader, **Then** его последние сохранённые настройки чтения восстанавливаются автоматически.
2. **Given** у пользователя уже есть сохранённые preferences, **When** он открывает другую книгу в том же personal reader workspace, **Then** reader использует те же базовые настройки чтения, если пользователь не менял их заново.
3. **Given** в persisted state отсутствует часть preference values или встречается неподдерживаемое значение, **When** reader восстанавливает настройки, **Then** он использует поддерживаемые сохранённые значения и безопасные defaults для отсутствующих частей без потери читаемости.

---

### User Story 3 - Сохранять цельный визуальный опыт между normal и zen mode (Priority: P2)

Читатель хочет свободно переключаться между обычным и zen mode, не получая два разных визуальных мира: выбранные preferences должны ощущаться как одна и та же reading environment с разной степенью chrome, а не как две несвязанные конфигурации.

**Why this priority**: После continuity, page-first UX и in-book search следующая важная зрелость reader-а — coherence между режимами. Если normal и zen расходятся по ощущениям, preferences только усиливают хаос вместо того, чтобы успокоить UX.

**Independent Test**: Можно настроить non-default preference combination, переключиться между normal и zen mode, выполнить ещё одно изменение и убедиться, что modes остаются согласованными и ничего не сбрасывают.

**Acceptance Scenarios**:

1. **Given** пользователь настроил non-default theme, font family и text-size model, **When** он переключается между normal и zen mode, **Then** reader сохраняет логически тот же reading comfort без отдельного ручного перенастроя для каждого режима.
2. **Given** пользователь находится в zen mode и меняет текстовые preferences, **When** он возвращается в normal mode, **Then** reader применяет эквивалентное presentation state и не откатывается к другому набору значений.
3. **Given** пользователь уже использует continuity, saved places или in-book search, **When** он переключает режимы после изменения preferences, **Then** эти reader flows продолжают работать без reset-эффектов и без потери canonical reading context.

### Edge Cases

- Что происходит, если пользователь никогда раньше не сохранял reader preferences?
- Что происходит, если persisted preference payload содержит только часть значений или устаревший неподдерживаемый вариант?
- Как reader должен вести себя, если пользователь меняет preferences во время активного поиска, работы с saved places или сразу после перехода по resume locator?
- Что происходит, если пользователь переключается между normal и zen mode с максимально узким content width, самым плотным или самым свободным line-height и non-default text size?
- Как reader должен вести себя, если выбранная комбинация preferences ухудшает контраст или читаемость до неприемлемого уровня?
- Что происходит, если пользователь изменяет preferences и сразу перезагружает страницу или закрывает сессию?

### Validation Focus

- save/restore reader preferences;
- применение preferences в normal mode;
- применение preferences в zen mode;
- переключение между modes без reset-effect;
- contrast/readability review для `light`, `sepia` и `dark`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Reader MUST предоставлять компактный и легко обнаруживаемый способ открыть preferences v1 прямо внутри reading experience, не требуя ухода с текущей reading surface.
- **FR-002**: Reader MUST поддерживать три reader theme-варианта: `light`, `sepia` и `dark`.
- **FR-003**: Reader MUST поддерживать как минимум два варианта font family для основного текста: `serif` и `sans`.
- **FR-004**: Reader MUST позволять пользователю изменять общий text-size model как reader-level настройку, применимую и в normal mode, и в zen mode.
- **FR-005**: Reader MUST позволять пользователю изменять line-height в пределах ограниченного набора значений, достаточных для заметного влияния на комфорт чтения.
- **FR-006**: Reader MUST позволять пользователю изменять content width в пределах ограниченного набора значений, достаточных для заметного влияния на комфорт чтения.
- **FR-007**: Изменение любой preference из v1 MUST отражаться в текущем reading presentation без необходимости повторно открывать книгу или вручную восстанавливать reading context.
- **FR-007A**: Preference changes MUST сохраняться сразу при каждом изменении control, без отдельной кнопки `Save` / `Apply` в первой версии.
- **FR-008**: Preference changes MUST NOT ломать canonical locator, continuity semantics, saved places, page-first navigation или текущий reading progress.
- **FR-008A**: Preference changes MUST сохранять активный search query/current match и saved places state; selection popover MAY закрываться, если после typographic/layout reflow его предыдущая геометрия больше не является надёжной.
- **FR-009**: Reader MUST сохранять preferences как user-scoped reading defaults, которые переживают завершение текущей сессии и доступны при следующем входе в reader.
- **FR-010**: Reader MUST восстанавливать последние сохранённые preferences автоматически при следующем открытии reader-а, без обязательной ручной перенастройки.
- **FR-010A**: При повторном открытии книги reader MUST сначала использовать preference payload, уже сохранённый для этой книги; если он отсутствует, reader MUST использовать latest user-scoped defaults как seed для first-open experience этой книги.
- **FR-011**: Reader MUST поддерживать визуально согласованное применение preferences в normal mode и zen mode, чтобы пользователь не настраивал два независимых режима вручную.
- **FR-012**: Switching between normal and zen mode MUST сохранять выбранные preferences и MUST NOT вызывать reset к отдельным mode-specific defaults в рамках v1.
- **FR-013**: Если persisted preference payload неполный, частично устаревший или содержит неподдерживаемое значение, reader MUST gracefully fall back к поддерживаемым defaults только для затронутых значений и MUST сохранять остальные валидные preferences.
- **FR-014**: Preferences v1 MUST оставаться ограниченными базовым comfort set-ом: theme, font family, shared text-size model, line-height и content width.
- **FR-015**: Preferences UI MUST оставаться calm/content-first и MUST NOT разрастаться в многоэкранный settings cockpit в первой версии.
- **FR-016**: Все поддерживаемые themes MUST сохранять достаточную читаемость основного текста и понятность ключевых reader controls в core reading flows.
- **FR-016A**: Все разрешённые сочетания theme, font family, text size, line-height и content width MUST быть curated и readable by construction; первая версия MUST NOT полагаться на warning, reset suggestion или auto-correction UX для исправления плохих комбинаций.
- **FR-017**: Reader MUST позволять пользователю meaningfully improve reading comfort less than за 15 секунд от момента открытия preferences surface при типовом happy-path сценарии.
- **FR-018**: Preferences v1 MUST не вводить per-book preset behavior, custom font sourcing или иные state-модели, которые усложняют mental model первой версии.

### Key Entities *(include if feature involves data)*

- **Reader Preference Profile**: Пользовательский набор базовых reading comfort choices, который определяет, как reader выглядит и ощущается при следующем открытии.
- **Shared Text-Size Model**: Единая настройка масштаба текста, которая должна применяться согласованно в normal и zen mode, вместо двух независимых режимных значений.
- **Reading Presentation State**: Итоговое состояние отображения текущего reader-а, включающее тему, семейство шрифта, размер текста, межстрочный ритм и ширину контента.
- **Preference Restoration**: Момент входа в reader, когда сохранённый user preference profile восстанавливается и становится текущей reading environment.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: В типовом happy-path сценарии пользователь может meaningfully изменить комфорт чтения менее чем за 15 секунд с момента открытия preferences surface.
- **SC-002**: После сохранения non-default preferences повторное открытие reader-а в последующей сессии восстанавливает тот же базовый reading comfort без обязательной ручной перенастройки.
- **SC-003**: Валидационные сценарии для normal mode, zen mode и mode switching подтверждают, что выбранные preferences сохраняются и не вызывают reset текущего reading context.
- **SC-004**: Для всех трёх поддерживаемых themes (`light`, `sepia`, `dark`) contrast/readability review не выявляет blocking issues в основном тексте и ключевых reader controls.
- **SC-005**: Preferences v1 повышает ощущение персонализированной reading environment, не превращая reader в перегруженную control surface и не нарушая calm/content-first характер продукта.

## MVP Boundary

- Reader preferences v1 ограничивается только тем, что помогает пользователю заметно улучшить комфорт чтения за считаные секунды.
- Settings persist between sessions и воспринимаются как личная базовая среда чтения, а не как одноразовый session tweak.
- Normal and zen mode остаются визуально coherent и не расходятся в отдельные preference universes.
- Slice не расширяет reader в сторону тяжелого personalization system beyond core reading comfort.

## Assumptions

- Preferences v1 являются user-scoped defaults для reader-а в целом, а не отдельными профилями на каждую книгу.
- Уже существующие continuity semantics и canonical locator остаются источником истины для reading position; preferences only change reading comfort, а не модель навигации.
- Текущий persisted reader state уже достаточен как substrate для хранения preference values без отдельной новой пользовательской сущности.
- Reader продолжает развиваться в local-first, calm/content-first направлении, поэтому настройки должны быть быстрыми, тихими и не мешать чтению.
- Если часть settings недоступна или отсутствует, reader выбирает безопасные readable defaults, а не блокирует открытие книги.

## Non-Goals

- Huge settings cockpit с большим количеством вторичных переключателей.
- Custom font uploads или иная поддержка пользовательских font assets.
- Обязательный OS theme sync, если он усложняет state model первой версии.
- Per-book preset system, библиотека профилей чтения или сложные preference templates.
