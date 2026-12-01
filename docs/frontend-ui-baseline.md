# Frontend UI Baseline

## Зачем этот документ

Зафиксировать практичный frontend baseline для следующей итерации UI/UX, чтобы редизайн не превращался в бесконечное переписывание самодельных primitives, форм и таблиц.

## Базовый стек

### Runtime
- Node.js `26.x`
- `Next.js 16`
- `React 19`
- `TypeScript 5.8`

### UI foundation
- `Tailwind CSS`
- `Radix UI`
- `shadcn/ui`
- `Lucide`

### Forms and validation
- `react-hook-form`
- `Zod`

### Operator-facing data UI
- `TanStack Table`

## Что это значит на практике

Проект не делает big-bang rewrite. Текущий custom CSS/UI слой сохраняется как совместимый переходный слой, но новые сложные компоненты следует строить поверх baseline-библиотек.

Целевая UX-модель рабочего каталога для большого фонда отдельно зафиксирована в `docs/catalog-search-workspace.md`.

На текущем этапе foundation уже добавлен в репозиторий:

- runtime фронтенда обновлён до `Next.js 16`;
- подключён `Tailwind CSS v4`;
- добавлен `components.json` для `shadcn/ui`;
- заведены базовые shared utilities и первые UI primitives в `frontend/components/ui/`.

Продуктовое направление интерфейса и концепт стартовой страницы описаны отдельно в `docs/design-direction-and-homepage.md`.

### Не делать с нуля без отдельного ADR
- `dialog`, `popover`, `dropdown`, `tooltip`, `sheet`, `tabs`;
- keyboard/focus management для accessibility-heavy widgets;
- form state/validation infrastructure;
- reusable data table/grid engine;
- icon set и icon wrappers без особой причины.

### Допустимо делать собственным кодом
- layout-композиции экранов `Аристотель`;
- library-specific cards, reader panels и operator dashboards;
- domain-specific presentational components поверх базовых primitives;
- специфичные для продукта CSS tokens и visual language.

## Порядок миграции

### Этап 1 — foundation
- [x] добавить `Tailwind CSS`;
- [x] ввести design tokens и базовые utility conventions;
- [x] завести `shadcn/ui`/`Radix UI` foundation для кнопок, полей и alerts;
- [x] dialog, sheet, tabs и popover;
- [x] navigation menus и form controls поверх react-hook-form + Zod.

Первичная library-nav остаётся списком ссылок (Чат / Каталог / Моё). Меню аккаунта — `DropdownMenu`, не `NavigationMenu`: горизонтальное mega-menu в тихий header не кладём. Канонический `Form` (`FormField` / `FormLabel` / `FormControl` / `FormMessage`) — для RHF-форм; фильтры каталога остаются native GET и используют layout-only `Field`.

### Этап 2 — shell and navigation
- [x] обновить app shell, header и основные navigation patterns;
- [x] явно развести маршруты `/catalog` (metadata-only discovery) и `/me/search` (personal full-text);
- [x] унифицировать empty / error / loading states;
- [x] русские kickers на library / companion / reader.

### Этап 3 — catalog
- [x] перевести каталог, карточки книг и документов и detail pages на новый visual baseline;
- [x] закрепить author-first workspace: без выбора автора список не показывается, а results state строится вокруг author + optional series;
- [x] перевести results state от старого explorer-layout к двухколоночной схеме `filters + grouped results` без preview-панели;
- [x] закрепить обязательную группировку результатов по языкам и сериям в обоих list modes;
- [x] закрепить scope messaging: общий каталог ищет только по metadata и не делает скрытый semantic/full-text fallback;
- [x] отделить editorial/public UX от operator UX.

### Этап 4 — reader
- [x] перевести reader на новый typographic/readability baseline;
- [x] добавить focus-mode primitives, sticky toolbar и удобную навигацию.

Обычный режим держит страничную навигацию, поиск, настройки и вход в дзен в sticky chrome над текстом. Дзен остаётся единственным focus-mode: полноэкранный overlay, chrome прячется в idle и открывается по hover/focus, перелистывание — зоны по краям и ←/→. Второй fullscreen-режим не вводим.

### Этап 5 — operator UI
- [x] перевести tables/forms/dashboard на `TanStack Table` + form baseline;
- [x] уменьшить объём ручной логики вокруг filters, actions и table presentation.

Operator tables (storage roots, scan jobs, ingest events, users, dashboard recents, eval metrics) рендерятся через shared `DataTable`. GET-фильтры остаются native и используют layout-only `Field`. Kickers в operator UI — английские; заголовки и действия остаются русскими.

## Guardrails

- не дублировать существующие возможности `Radix UI` и `shadcn/ui`;
- не писать собственный form framework;
- не писать собственный table engine;
- не смешивать public catalog UX и operator density rules в одну визуальную модель;
- UI migration должна быть поэтапной и не должна ломать существующие маршруты или API-contracts.

## Definition of done для baseline adoption

Frontend baseline можно считать принятым, когда:

- добавлен `Tailwind CSS` и согласован token layer;
- для новых interactive primitives используются `Radix UI`/`shadcn/ui`;
- для новых форм используется `react-hook-form` + `Zod`;
- для новых operator tables используется `TanStack Table`;
- документация и README frontend отражают это как официальную политику проекта.
