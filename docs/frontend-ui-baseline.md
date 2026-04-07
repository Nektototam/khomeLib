# Frontend UI Baseline

## Зачем этот документ

Зафиксировать практичный frontend baseline для следующей итерации UI/UX, чтобы редизайн не превращался в бесконечное переписывание самодельных primitives, форм и таблиц.

## Базовый стек

### Runtime
- Node.js `22.x`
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
- [ ] расширить набор primitives для dialogs, popovers, navigation и form controls.

### Этап 2 — shell and navigation
- обновить app shell, header и основные navigation patterns;
- явно развести маршруты `/catalog` (metadata-only discovery) и `/me/search` (personal full-text);
- унифицировать section headers, actions, badges, empty/error/loading states.

### Этап 3 — catalog
- перевести каталог, карточки книг и документов и detail pages на новый visual baseline;
- закрепить author-first workspace: без выбора автора список не показывается, а results state строится вокруг author + optional series;
- перевести results state от старого explorer-layout к двухколоночной схеме `filters + grouped results` без preview-панели;
- закрепить обязательную группировку результатов по языкам и сериям в обоих list modes;
- закрепить scope messaging: общий каталог ищет только по metadata и не делает скрытый semantic/full-text fallback;
- отделить editorial/public UX от operator UX.

### Этап 4 — reader
- перевести reader на новый typographic/readability baseline;
- добавить focus-mode primitives, sticky toolbar и удобную навигацию.

### Этап 5 — operator UI
- перевести tables/forms/dashboard на `TanStack Table` + form baseline;
- уменьшить объём ручной логики вокруг filters, actions и table presentation.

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
