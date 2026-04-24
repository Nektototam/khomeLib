# Reader Best Practices Audit

## Зачем этот документ

Зафиксировать экспертную оценку текущего состояния browser reader в `Аристотеле` относительно лучших практик современных reading applications, чтобы не потерять общую картину при дальнейшем refactoring и не принимать локальные UX-решения без общей рамки.

Документ опирается на:

- продуктовые документы `docs/design-direction-and-homepage.md`, `docs/frontend-ui-baseline.md`;
- текущую feature-спецификацию `specs/018-reader-page-first-ux/`;
- текущую реализацию reader-среза во `frontend/components/reader/`;
- проверенные regression suites reader-а.

## Краткий вердикт

Текущая читалка уже выглядит как **сильный browser-based reader для локальной цифровой библиотеки**, а не как случайный экран с текстом. Её сильные стороны — continuity architecture, calm content-first direction, понятное разделение normal/zen mode и уважительное тестовое покрытие. Её главные ограничения — неполная зрелость personalization, annotations, accessibility и in-book utilities.

Итоговая формула:

> Хорошая и профессионально собранная читалка с сильным фундаментом, но пока не fully mature dedicated reading app первого эшелона.

## Шкала оценки

- **Сильно** — решение соответствует хорошим практикам и выглядит зрелым.
- **Нормально** — рабочее и разумное решение, но не эталон.
- **Слабо** — видимый пробел или заметное UX-ограничение.
- **Отсутствует** — важный reader capability пока не просматривается в текущем слое.

## Аудит по 20 критериям

| # | Критерий | Оценка | Заключение | Рекомендация |
|---|---|---|---|---|
| 1 | Продуктовая роль reader-а | **Сильно** | Reader оформлен как отдельный calm/focus режим, а не побочный экран каталога. | Сохранять отдельную UX-идентичность reader-а. |
| 2 | Content-first иерархия | **Сильно** | Визуально текст и чтение важнее служебной телеметрии. | Не перегружать status/panel слой новыми метками. |
| 3 | Типографический комфорт | **Сильно** | Хорошая ширина строки, line-height и спокойный visual tone. | Развить до полноценной системы reading preferences. |
| 4 | Calm visual language | **Сильно** | Нет SaaS-dashboard эстетики и визуального шума. | Удерживать дисциплину и избегать UI drift. |
| 5 | Normal mode как reading workspace | **Нормально** | Полезен и функционален, но местами перегружен вторичными блоками. | Часть утилитарных элементов перевести в collapsible/drawer patterns. |
| 6 | Zen mode как focus mode | **Сильно** | Уже ощущается как отдельная reader-сцена с низким уровнем шума. | Добавить auto-hide chrome и richer preferences. |
| 7 | Page-first navigation | **Нормально** | Очень достойно для browser reader, но ещё не genuinely reader-native pagination. | Не спешить с rewrite engine, пока не закрыты reader must-haves. |
| 8 | Корреляция текста и прогресса | **Нормально → Сильно** | После section/book split normal mode стал существенно честнее и понятнее. | Сохранить dual-context model и улучшить jump/scrub affordances. |
| 9 | Resume / continue reading | **Сильно** | Resume опирается на устойчивый locator, а не на хрупкий viewport. | Сохранить это как architectural invariant. |
| 10 | Persistence модели чтения | **Сильно** | Canonical locator model — одна из сильнейших частей reader-а. | Не деградировать её до page-number-only semantics. |
| 11 | Работа с главами и anchor navigation | **Нормально** | Chapter navigation есть, но chapter model пока в основном навигационная. | Добавить richer chapter progress и next/prev chapter actions. |
| 12 | Selection / quote workflow | **Нормально** | Есть хороший базовый workflow: selection, copy, mark, Lyceum handoff. | Сократить путь от выделения к осмысленному действию. |
| 13 | Annotation depth | **Слабо** | Пока нет зрелой модели bookmark/highlight/note и annotation list UX. | Следующий крупный шаг — Annotations v1. |
| 14 | Reader personalization | **Слабо** | Font scale и frontmatter toggle — хороший старт, но этого мало. | Добавить themes, font family, width, line-height, prefs persistence. |
| 15 | In-book search | **Отсутствует** | Нет одной из базовых capabilities зрелой читалки. | Высокий приоритет: поиск по текущей книге. |
| 16 | Accessibility: keyboard | **Нормально** | Keyboard path и shortcut metadata уже есть. | Довести до полного keyboard-only flow. |
| 17 | Accessibility: dialog/focus/SR maturity | **Слабо** | a11y-основа есть, но не видно зрелого pass уровня best-in-class. | Нужен отдельный accessibility hardening pass. |
| 18 | Mobile / tablet ergonomics | **Слабо** | Reader честно desktop-first, но universal reader practices требуют большего. | Провести touch/tablet-specific pass. |
| 19 | Устойчивость к разным форматам | **Нормально** | Архитектура дружит и с `text/plain`, и с `text/html`. | Следить за edge cases сложного HTML. |
| 20 | Тестовая защищённость reader-а | **Сильно** | Reader уже прикрыт meaningful unit/integration regressions. | Сохранять reader testing как обязательный quality gate. |

## Сводный итог

- **Сильно:** 8
- **Нормально:** 7
- **Слабо:** 4
- **Отсутствует:** 1

Практический вывод:

- как browser-based reader для локальной библиотеки — **сильно выше среднего**;
- как mature general-purpose reading app — **ещё не финальный уровень**;
- как фундамент для следующего этапа развития — **очень сильный**.

## Главные сильные стороны

1. **Continuity architecture**: locator-based persistence собрана правильно.
2. **Calm product direction**: reader ощущается самостоятельным чтательским режимом.
3. **Mode separation**: normal и zen mode различаются по роли, а не только по стилю.
4. **Regression discipline**: reader-задачи уже прикрываются meaningful тестами.

## Главные пробелы

1. Нет **in-book search**.
2. Не хватает зрелой **reader preferences** системы.
3. Не хватает полноценной **annotation model**.
4. Нет полноценного **accessibility hardening pass**.
5. Normal mode всё ещё слегка перегружен как long-form reading surface.

## Что считать признаком успешного следующего этапа

Следующий reader milestone можно считать удачным, если после него reader:

- поддерживает поиск внутри книги;
- даёт пользователю основные настройки чтения;
- умеет различать bookmark/highlight/note;
- остаётся continuity-safe при всех этих улучшениях;
- не теряет calm visual identity.
