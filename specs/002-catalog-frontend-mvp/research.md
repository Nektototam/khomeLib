# Research: Catalog frontend MVP

## Decision: Use Next.js App Router with server-driven data fetching

### Rationale

- Frontend slice остаётся простым и local-first: list/detail страницы могут запрашивать backend напрямую без тяжёлого клиентского state management.
- Query parameters (`q`, `limit`, `offset`) естественно встраиваются в App Router и дают shareable URLs.
- Это лучше согласуется с будущим reader/admin shell, чем чисто статический frontend scaffold.

### Alternatives considered

- **Pure client SPA**: отклонено из-за лишней сложности с loading/error/pagination state для первого MVP.
- **Generate static pages**: отклонено, потому что каталог и text status зависят от живого backend state.

## Decision: Keep catalog access anonymous in MVP

### Rationale

- Spec clarification прямо зафиксировал анонимный browse для list/detail.
- Это минимизирует трение для первого пользовательского сценария и не блокирует будущие персональные функции.

### Alternatives considered

- **Require auth immediately**: отклонено как преждевременное усложнение.
- **Full role split admin/user in this feature**: отклонено, поскольку это отдельный feature slice.

## Decision: Support only simple text search and standard pagination

### Rationale

- `q` + `limit/offset` покрывают основной browse flow и уже соответствуют общей API-конвенции проекта.
- Простая пагинация проще в тестировании и предсказуемее для локального UI, чем infinite scroll.

### Alternatives considered

- **Advanced filters**: отклонены как scope creep.
- **Infinite scroll**: отклонён как менее управляемый и менее прозрачный для MVP/смоук-тестов.

## Decision: Detail page provides file download links, not reader launch

### Rationale

- Download links дают немедленную полезность и подтверждают связь `content_item -> content_files`.
- Кнопка `Read` и richer reader contract уже принадлежат `003-reader-mvp`.

### Alternatives considered

- **Metadata-only detail page**: отклонено как недостаточно полезное UX.
- **Reader button in this feature**: отклонено, чтобы не смешивать slices.

## Decision: Include backend enabling work inside this vertical slice

### Rationale

- Live backend currently paginates `content-items`, but does not accept `q`.
- Live backend exposes file metadata but does not yet implement `GET /api/v1/content-files/{contentFileId}/download`.
- Constitution prefers vertical slices over layer-only work, so frontend MVP must bring required backend contract changes with it.

### Alternatives considered

- **Ignore missing backend support and mock search/download in frontend**: отклонено как нарушение contract-driven delivery.
- **Split backend fixes into separate feature**: отклонено, потому что тогда текущий feature не смог бы выполнить собственные user stories.