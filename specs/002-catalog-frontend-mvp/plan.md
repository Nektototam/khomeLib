# Implementation Plan: Catalog frontend MVP

**Branch**: `[002-catalog-frontend-mvp]` | **Date**: 2026-04-01 | **Spec**: `D:\khomeLib\specs\002-catalog-frontend-mvp\spec.md`
**Input**: Feature specification from `/specs/002-catalog-frontend-mvp/spec.md`

## Summary

Собрать первый пользовательский frontend slice для `Аристотеля`: анонимный web-каталог на Next.js с простым текстовым поиском, обычной пагинацией, detail page и download-ссылками на файлы. Для выполнения spec потребуется не только frontend scaffold, но и минимальная backend-доработка контрактов: текущий `GET /api/v1/content-items` ещё не принимает `q`, а `GET /api/v1/content-files/{id}/download` пока не реализован.

## Technical Context

**Language/Version**: TypeScript 5.x, Node.js 22 LTS, Python 3.13 for backend enabling work  
**Primary Dependencies**: Next.js App Router, React 19, built-in `fetch`, FastAPI, SQLAlchemy 2  
**Storage**: N/A on frontend; PostgreSQL-backed catalog on backend; local file paths remain in storage roots  
**Testing**: pytest for backend contract additions, lightweight frontend smoke/integration checks, manual local browse smoke  
**Target Platform**: Desktop browser in local development on Windows, later Linux/container runtime  
**Project Type**: Web application with supporting backend API changes  
**Performance Goals**: Initial catalog page for 20 items renders comfortably in local dev; search and page transitions should feel immediate on local network/dev machine and avoid unnecessary client-side overfetching  
**Constraints**: Local-first, anonymous catalog access, no embedded reader in this feature, simple `q` search only, limit/offset pagination, keep scope aligned with existing backend DTOs where possible  
**Scale/Scope**: Single-user/private deployment for MVP; catalog pages sized around 20 items; enough structure to grow into admin shell and reader later

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First**: PASS — feature remains fully local, anonymous, and does not require cloud dependencies beyond development tooling.
- **II. Vertical Slices over Layer-Only Work**: PASS — slice combines backend contract fixes, frontend browse UI, and operational smoke validation.
- **III. Persisted Ingestion Truth**: PASS — UI reads only persisted `content_items`, `content_files`, and `text_chunks`-derived status.
- **IV. Contract-Driven, Test-Backed Delivery**: PASS — plan includes explicit contract docs plus backend/frontend verification for search, pagination, detail, files, and text status.
- **V. Simplicity, Observability, and Evolutionary Design**: PASS — no reader embedding, no advanced filters, and no auth in this slice; future reader/admin additions remain possible.

## Project Structure

### Documentation (this feature)

```text
specs/002-catalog-frontend-mvp/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── catalog-frontend-api.yaml
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   ├── router.py
│   │   └── routes/
│   │       ├── content_items.py
│   │       └── content_files.py
│   ├── schemas/
│   │   └── content_items.py
│   └── services/
│       ├── content_items.py
│       └── content_files.py
└── tests/
    └── test_content_items_api.py

frontend/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── loading.tsx
│   ├── error.tsx
│   └── items/
│       └── [id]/page.tsx
├── components/
│   ├── catalog/
│   └── ui/
├── lib/
│   ├── api/
│   ├── types/
│   └── formatters/
├── tests/
│   ├── integration/
│   └── unit/
└── README.md
```

**Structure Decision**: Выбран web-app split `backend/` + `frontend/`. Frontend строится на Next.js App Router с server-driven data fetching для list/detail и query-param state для `q`, `limit`, `offset`. Небольшая backend-доработка входит в feature как enabling work для поиска и download links.

## Phase 0 Research Output

- Исследование подтвердило, что Next.js App Router подходит лучше всего для local-first MVP с минимальным клиентским состоянием.
- Выявлено текущее расхождение между spec и backend: `GET /api/v1/content-items` в live-code поддерживает `limit/offset`, но не `q`; download endpoint для `content_files` отсутствует.
- Принято решение держать поиск и пагинацию в URL search params, чтобы shareable-state не требовал дополнительного клиента-хранилища.

## Phase 1 Design Output

- `data-model.md` определяет UI-facing сущности каталога, query state и статусные модели.
- `contracts/catalog-frontend-api.yaml` фиксирует требуемый контракт для list/detail/files/text-status/download.
- `quickstart.md` задаёт локальный запуск backend + frontend для smoke-проверки.

## Implementation Notes

1. **Backend alignment first**: добавить `q`-search в `content-items` и реализовать download route для `content_files`, чтобы frontend не строился поверх несуществующих возможностей.
2. **Frontend shell second**: поднять Next.js app, типы DTO и API helpers.
3. **MVP browse flow third**: реализовать list + query + pagination + detail + download links + text readiness.
4. **Smoke validation last**: подтвердить сценарий локального browse flow на живом backend.

## Risks and Mitigations

- **Risk**: Реальные DTO backend могут эволюционировать во время работы над frontend.  
  **Mitigation**: держать контракты в `contracts/catalog-frontend-api.yaml` и опираться на существующие schema DTO.
- **Risk**: Фича начнёт расползаться в полноценный reader.  
  **Mitigation**: download links разрешены, `Read` explicitly excluded и перенесён в `003-reader-mvp`.
- **Risk**: Search UX потребует сложной фильтрации раньше времени.  
  **Mitigation**: ограничить MVP одним `q` и стандартной пагинацией.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Небольшая backend-доработка в frontend feature | Spec требует search и download links, а live backend их пока не даёт | Чисто frontend-реализация не закрывает user stories и нарушает vertical-slice принцип |
