# Implementation Plan: Reader Continuity

**Branch**: `[013-reader-continuity]` | **Date**: 2026-04-06 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/013-reader-continuity/spec.md`

## Summary

Сделать continuity первым execution-grade slice reader workspace: превратить уже существующий persisted reader state и personal context в надёжный return-to-book workflow. Вместо новой persistence-модели фича должна ужесточить semantics сохранения reader state, научить reader восстанавливать meaningful saved position и сделать continuity видимой через resume CTA и compact current-context UX на reader-поверхностях.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.8.3, Node.js 22+  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Alembic, Pydantic, psycopg3, Next.js 16 App Router, React 19, Vitest, pytest  
**Storage**: PostgreSQL as primary persisted store; SQLite for backend tests; existing `UserReaderState` table as canonical continuity substrate; browser localStorage may remain only as a non-authoritative UX fallback where it already exists  
**Testing**: pytest backend API/integration tests, Vitest frontend integration/unit tests, manual browser smoke for `/me` and `/items/[id]/read` continuity flow  
**Target Platform**: Local Windows development, Linux/container runtime, desktop browser usage in local-first home deployment  
**Project Type**: Full-stack web application (FastAPI backend + Next.js frontend)  
**Performance Goals**: Resume-reading and personal-context lookups should feel instantaneous in local deployment (target ≤ 200 ms p95 for `reader-state` and ≤ 300 ms p95 for `/me/context` under typical small-home-library load)  
**Constraints**: Local-first and privacy-first; continuity must remain strictly user-scoped; no new storage subsystem; no regression for existing reader modes (`fb2-html`, `epub-html`, `plain-text`, chunked flows where already present); opening a book must not blindly reset saved position; UI should stay compact and avoid verbose chrome  
**Scale/Scope**: Small trusted multi-user home library (dozens of accounts, tens of thousands of catalog items, low concurrent activity, a handful of active in-progress books per user)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: Continuity stays entirely local and user-scoped over existing persistence; no cloud identity or external state service is introduced.
- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: The slice spans backend continuity semantics, explicit API behavior, reader hydration, and user-visible resume/context UX on frontend surfaces.
- **III. Persisted Ingestion Truth — ✅ PASS**: The feature reuses persisted `UserReaderState` and reader-ready artifacts instead of inventing a parallel ad hoc continuity mechanism; it remains compatible with user-scoped readable copies.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: Plan requires explicit API/state behavior verification for first-open, resume, fallback, and user isolation paths across backend and frontend tests.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The design strengthens existing persistence and UI surfaces rather than adding a new subsystem, while leaving clean extension points for zen mode, annotations, and richer history.

**Post-design re-check**: No constitution violations identified. The feature remains local-first, vertical, contract-driven, and intentionally incremental on top of the current personalization substrate.

## Project Structure

### Documentation (this feature)

```text
specs/013-reader-continuity/
├── plan.md
├── implementation-outline.md
├── research.md                 # planned Phase 0 output
├── data-model.md               # planned Phase 1 output
├── quickstart.md               # planned Phase 1 output
├── contracts/                  # planned Phase 1 output
└── tasks.md                    # planned Phase 2 output
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       └── me.py
│   ├── schemas/
│   │   └── personalization.py
│   ├── services/
│   │   ├── personalization.py
│   │   └── reader.py
│   └── models/
│       └── user_reader_state.py
└── tests/
    ├── test_personalization_api.py
    └── test_reader_api.py

frontend/
├── app/
│   ├── items/[id]/read/page.tsx
│   └── me/page.tsx
├── components/
│   ├── app/
│   │   └── personal-context.tsx
│   └── reader/
│       └── reader-view.tsx
├── lib/
│   ├── api/
│   │   └── personalization.ts
│   ├── server/
│   │   └── personalization.ts
│   └── types/
│       └── personalization.ts
└── tests/
    ├── integration/
    │   └── content-item-reader.spec.ts
    └── unit/
        └── personalization-api.spec.ts
```

**Structure Decision**: Выбран full-stack web-application slice. Backend остаётся source of truth для continuity semantics и personal context aggregation, а frontend получает deterministic resume hydration и более явный reader workspace UX без отдельной continuity-подсистемы.

## Phase 0 Research Output

- Текущая continuity substrate уже существует: `GET/PUT /api/v1/me/content-items/{id}/reader-state`, `/api/v1/me/context`, `UserReaderState`, `continue_reading` и `recently_opened`.
- Главный product/technical risk уже виден в `frontend/components/reader/reader-view.tsx`: reader state сохраняется на mount с дефолтным locator и `progress_percent: 0`, что может ослаблять сохранённый meaningful state.
- `personal-context` уже показывает продолжение чтения и историю, но пока это ближе к raw activity list, чем к deliberate continuity UX.
- Новая persistence-модель не нужна; фича должна переиспользовать и укрепить существующие API contracts и user-scoped state.
- Continuity должна оставаться совместимой с текущими reader режимами и не должна тащить в этот slice annotations, statistics, zen mode или Lyceum behavior.

## Phase 1 Design Output

- `research.md` должен зафиксировать, что именно считается meaningful locator для HTML, plain-text и chunked-reading scenarios, а также когда update считается weak/default и не должен перетирать сохранённое состояние.
- `data-model.md` должен описать `UserReaderState`, `MeaningfulLocator`, `CurrentReadingContext` и derived `ContinueReadingEntry` с инвариантами user isolation и non-destructive resume semantics.
- `contracts/reader-continuity.openapi.yaml` должен задокументировать continuity-relevant behavior существующих `/me/context` и `/me/content-items/{id}/reader-state` endpoints, включая first-open, 404/no-state, resume-friendly response shape и fallback semantics.
- `quickstart.md` должен описать manual smoke flow: first open → save progress → reopen → verify resume CTA/context on `/me` and reader surface.

## Implementation Notes

1. **Stabilize backend continuity semantics first**: уточнить `backend/app/services/personalization.py`, чтобы weak default updates не ухудшали более ценный `current_locator`, а timestamps/open_count оставались осмысленными для resume UX.
2. **Define a continuity-friendly locator contract**: при необходимости расширить `backend/app/schemas/personalization.py` и reader-side handling так, чтобы locators были применимы к `chapters`, `plain-text` paragraph anchors и chunked reader positions без breaking change в текущих API routes.
3. **Hydrate reader before persisting defaults**: переработать `frontend/components/reader/reader-view.tsx`, чтобы оно сначала пыталось получить existing reader state, вычисляло effective reading position и только затем сохраняло state по факту meaningful user movement/progress, а не на слепом mount.
4. **Expose continuity through visible UX**: усилить `frontend/components/app/personal-context.tsx` и reader surface так, чтобы пользователь видел явный `Продолжить чтение`, progress, last-opened signal и компактный current-context summary вместо просто списка активности.
5. **Keep first-open behavior explicit**: разделить сценарии `no saved state yet` и `saved state exists`, чтобы empty-state и first-open UX были честными и не маскировались под continuity.
6. **Test regression boundaries aggressively**: расширить `backend/tests/test_personalization_api.py`, `backend/tests/test_reader_api.py`, `frontend/tests/integration/content-item-reader.spec.ts` и смежные frontend tests на first-open, saved-resume, weak-default-clobbering prevention и user isolation.

## Risks and Mitigations

- **Risk**: попытка быстро «починить» continuity только на фронтенде оставит backend semantics неоднозначной.  
  **Mitigation**: зафиксировать weak-vs-meaningful update rules в backend service logic и покрыть их API tests.
- **Risk**: разные reader modes (`html`, `plain-text`, chunked`) могут потребовать несовместимые locator shapes.  
  **Mitigation**: описать normalized locator contract и разрешённые fallback rules до начала детального UI implementation.
- **Risk**: resume hydration может конфликтовать с уже существующим local/browser fallback.  
  **Mitigation**: сделать remote persisted state primary source of truth, а local cache оставить только запасным UX-механизмом там, где он уже полезен.
- **Risk**: continuity UX может снова превратиться в verbose dashboard вместо quick-scan рабочего контекста.  
  **Mitigation**: держать интерфейс компактным, action-oriented и согласованным с product preference на минимизацию служебного текста.
- **Risk**: попытка включить в этот slice annotations, statistics или zen mode размоет delivery и увеличит объём hidden design work.  
  **Mitigation**: жёстко удерживать scope на return-to-book loop и continuity semantics, оставляя follow-up hooks для следующих reader slices.

## Complexity Tracking

No constitution violations or complexity exceptions identified for this slice.
