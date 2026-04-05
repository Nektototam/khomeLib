# Implementation Plan: Поиск по метаданным и полнотекстовый поиск в личной библиотеке

**Branch**: `[012-personal-library-search]` | **Date**: 2026-04-05 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/012-personal-library-search/spec.md`

## Summary

Перевести глобальный каталог в строгий metadata-only режим, но сделать этот режим богаче за счёт расширенного FB2 bibliographic extraction и явной metadata search projection, а полнотекстовый поиск сохранить только в user-scoped personal library на основе личных копий и их локальных search artifacts. Канонический текст остаётся в storage roots / ZIP / исходных файлах; `content_texts` / `text_chunks` больше не должны служить скрытым глобальным поисковым слоем для каталогового UX.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.8.3, Node.js 22+  
**Primary Dependencies**: FastAPI 0.115+, SQLAlchemy 2, Alembic, psycopg3, pgvector (existing but not for global catalog search), Next.js 16.2, React 19, Zod, Vitest, pytest  
**Storage**: PostgreSQL as primary store; SQLite for backend tests; user-scoped filesystem artifacts under `data/runtime/users/`; storage roots may point to NAS/local/ZIP-backed source files  
**Testing**: pytest backend API/integration tests, targeted ingestion/catalog/personalization/reader tests, Vitest frontend unit/integration tests, local manual smoke through catalog + personal search flows  
**Target Platform**: Local Windows development, Linux/container runtime, browser-based local-first deployment  
**Project Type**: Full-stack web application (FastAPI backend + Next.js frontend + worker-capable backend services)  
**Performance Goals**: Global metadata search should stay responsive without whole-library text materialization (target ≤ 250 ms p95 for common catalog queries on local PostgreSQL); personal full-text search should return the first page within ≤ 500 ms p95 across a typical user-sized personal library  
**Constraints**: Global search remains metadata-only; no whole-library full-text corpus, no global OpenSearch-scale indexing, no global semantic search in catalog UX, no hidden fallback to global text search; canonical text remains in source storage; searchable artifacts may exist only in user-scoped layers; multi-user isolation must be strict; stale personal copies must be detected and explained  
**Scale/Scope**: Small trusted multi-user home library (dozens of users, tens of thousands of catalog records, hundreds of personal copies per active user, source corpus primarily FB2/ZIP-backed with additional EPUB/PDF documents)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|---|---|---|
| I. Local-First and Privacy-First | ✅ PASS | Search remains fully local over persisted metadata and user-scoped artifacts; no cloud search service or shared external index is introduced. |
| II. Vertical Slices over Layer-Only Work | ✅ PASS | The slice spans ingestion metadata coverage, backend contracts, personal artifact lifecycle, and frontend UX separation between catalog and personal search. |
| III. Persisted Ingestion Truth | ✅ PASS | Canonical truth remains `storage_roots` / `content_items` / `content_files`; reader and personal search use user-scoped derived artifacts instead of turning PostgreSQL into a raw-text store. |
| IV. Contract-Driven, Test-Backed Delivery | ✅ PASS | The design expands DTOs/contracts explicitly and requires backend/frontend regression coverage for metadata search, personal search, stale-copy handling, and user isolation. |
| V. Simplicity, Observability, and Evolutionary Design | ✅ PASS | The chosen design prefers a small metadata-only search projection plus user-scoped sidecars over a new global search subsystem; freshness and scope are made observable in API/UI states. |

**Post-design re-check**: No constitution violations identified. The design preserves local-first storage boundaries, keeps the slice vertically integrated, and avoids introducing a shared raw-text corpus while still expanding global discovery usefulness.

## Project Structure

### Documentation (this feature)

```text
specs/012-personal-library-search/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── personal-library-search.openapi.yaml
├── checklists/
└── tasks.md                         # Phase 2 output; not created by this planning step
```

### Source Code (repository root)

```text
backend/
├── alembic/versions/
│   └── 20260405_00xx_add_content_item_searchable_metadata_text.py   # planned
├── app/
│   ├── api/
│   │   └── routes/
│   │       ├── content_items.py
│   │       ├── me.py
│   │       ├── opds.py
│   │       └── search.py                                             # catalog semantic surface removal/deprecation boundary
│   ├── models/
│   │   ├── content_file.py
│   │   ├── content_item.py
│   │   └── user_content_artifact.py
│   ├── schemas/
│   │   ├── content_items.py
│   │   ├── personalization.py
│   │   └── search.py                                                 # only if retained outside catalog scope
│   └── services/
│       ├── content_items.py
│       ├── ingestion.py
│       ├── opds.py
│       ├── personal_content.py
│       ├── personalization.py
│       ├── reader.py
│       └── semantic.py                                               # no longer used as catalog fallback
└── tests/
    ├── test_content_items_api.py
    ├── test_ingestion_metadata.py
    ├── test_opds_api.py
    ├── test_personalization_api.py
    ├── test_reader_api.py
    └── test_personal_library_search_api.py                           # planned

frontend/
├── app/
│   ├── catalog/page.tsx
│   └── me/
│       ├── page.tsx
│       └── search/page.tsx                                           # planned explicit personal-search surface
├── components/
│   ├── app/
│   │   └── personal-context.tsx
│   ├── catalog/
│   │   ├── catalog-hero.tsx
│   │   ├── catalog-list.tsx
│   │   ├── catalog-preview-pane.tsx
│   │   └── semantic-search-results.tsx                               # remove/repurpose into metadata-scope explainer
│   └── personal/
│       └── personal-library-search.tsx                               # planned
├── lib/
│   ├── api/
│   │   ├── content-items.ts
│   │   └── personalization.ts
│   ├── formatters/
│   │   └── catalog-query.ts
│   └── types/
│       ├── content-items.ts
│       └── personalization.ts
└── tests/
    ├── integration/
    │   └── personal-library-search.spec.ts                           # planned
    └── unit/
        └── catalog-search-scope.spec.ts                              # planned
```

**Structure Decision**: Выбран full-stack web-application slice. Backend получает richer metadata extraction, metadata-only catalog search projection, user-scoped personal full-text search и freshness-aware personal artifact handling; frontend получает отдельные UX-поверхности для global catalog metadata search и personal full-text search с явным объяснением границ режима.

## Phase 0 Research Output

- `research.md` фиксирует решение заменить глобальный текстовый поиск на metadata-only projection (`searchable_metadata_text`) вместо использования `content_texts` / `text_chunks`.
- Подтверждено, что FB2 Metadata Coverage Matrix должна раскладываться на две явные поверхности: searchable normalized metadata и explainable raw metadata tail внутри `ContentFile.raw_metadata_json`.
- Выбран user-scoped механизм личного полнотекстового поиска: только `UserContentArtifact` + локальные sidecar search artifacts в личной директории пользователя.
- Для личного поиска выбран отдельный authenticated contract (`/me/search/full-text`) с явной маркировкой `search_scope = personal-full-text`.
- Stale personal copies решено определять через существующий `source_signature` и ленивую refresh/check стратегию вместо преждевременного фонового reconcile-сабсистемы.
- Текущий catalog semantic preview признан несовместимым с новым продуктовым обещанием и должен быть убран из global search UX без неявного fallback.

## Phase 1 Design Output

- `data-model.md` описывает planned `ContentItem.searchable_metadata_text`, richer `ContentFile.raw_metadata_json` bibliographic structure, derived `CatalogBibliographicMetadata`, `PersonalTextAvailability` и `PersonalFullTextSearchHit`.
- `contracts/personal-library-search.openapi.yaml` задаёт planned REST contract для enriched catalog DTOs, explicit personal copy availability и authenticated personal full-text search.
- `quickstart.md` описывает manual smoke path для richer FB2 metadata coverage, metadata-only catalog search, personal full-text search, multi-user isolation и stale-copy handling.
- Плановая agent context update должна зафиксировать, что feature опирается на metadata-only catalog strategy и user-scoped searchable artifacts, а не на whole-library text corpus.

## Implementation Notes

1. **Expand FB2 metadata extraction first**: обновить `backend/app/services/ingestion.py`, чтобы из матрицы покрытия извлекались как минимум `original title`, `translators`, `genres`, `keywords`, `source/original language`, `raw publication date`, `publisher`, `ISBN/identifiers`, а также explainable document/provenance tail в `raw_metadata_json`.
2. **Add an explicit global metadata search projection**: ввести в `backend/app/models/content_item.py` и миграции поле наподобие `searchable_metadata_text`, обновляемое при ingestion/reingestion и включающее только metadata-поля, разрешённые для глобального поиска. Это и есть замена текущим остаточным зависимостям каталогового поиска от text-like слоёв.
3. **Refactor catalog query building**: заменить `_build_text_search_clause` в `backend/app/services/content_items.py` на metadata-only builder, который использует `ContentItem` поля + new metadata projection; тот же builder должен использоваться в `backend/app/services/opds.py`, чтобы OPDS search не оставался тайным глобальным текстовым контуром.
4. **Enrich catalog DTOs without mixing in global full text**: расширить `backend/app/schemas/content_items.py` и `frontend/lib/types/content-items.ts` полями `original_title`, translator-role contributors, `genres`, `keywords`, identifier metadata и detail-level raw/explainable bibliography, сохранив явный scope-маркер `catalog-metadata`.
5. **Keep personal search strictly user-scoped**: расширить `backend/app/services/personal_content.py`, `backend/app/services/personalization.py`, `backend/app/services/reader.py` и `backend/app/api/routes/me.py` так, чтобы reader/open/add flows materialize or refresh personal artifacts and a new `/me/search/full-text` route scanned only the current user’s search sidecars.
6. **Represent availability and freshness explicitly**: заменить модель “404 means nothing exists” на explainable personal-text availability projection (`absent`, `ready`, `stale`, `error`) в `backend/app/schemas/personalization.py`, чтобы UI мог честно показать, почему книга глобально найдена, но ещё не доступна для личного full-text поиска.
7. **Remove hidden global fallbacks**: перестать вызывать `searchSemanticContent` из `frontend/app/catalog/page.tsx`; `frontend/components/catalog/semantic-search-results.tsx` либо удалить, либо превратить в объясняющий metadata-only scope блок. Если `/search/semantic` и `backend/app/services/semantic.py` остаются временно для других маршрутов, они не должны использоваться каталогом и не должны рекламироваться как global search.
8. **Build a distinct personal-search UX**: добавить отдельную личную search surface (например, `frontend/app/me/search/page.tsx` + `frontend/components/personal/personal-library-search.tsx`) и обновить `frontend/app/me/page.tsx`, `frontend/components/app/personal-context.tsx`, `frontend/lib/api/personalization.ts` и `frontend/lib/types/personalization.ts`, чтобы пользователь видел разницу между shared catalog metadata search и personal full-text search.
9. **Test the matrix, isolation, and no-fallback guarantees**: расширить `backend/tests/test_ingestion_metadata.py` matrix-driven assertions, `backend/tests/test_content_items_api.py` metadata-only catalog scenarios, `backend/tests/test_personalization_api.py` multi-user isolation/availability states, добавить personal full-text API coverage и frontend smoke checks на разделение global vs personal search.

## Risks and Mitigations

- **Risk**: richer FB2 extraction may become inconsistent across ZIP-backed and regular FB2 files.  
  **Mitigation**: keep archive-backed tests paired with plain-file tests and assert the same normalized bibliographic projection in both cases.
- **Risk**: catalog search may accidentally keep using global text helpers through old service paths (`content_items`, `opds`, semantic preview).  
  **Mitigation**: centralize metadata-only query construction in one service function and cover the “phrase exists only in body text” negative case in backend and frontend tests.
- **Risk**: personal full-text search could regress into scanning stale or чужие artifacts.  
  **Mitigation**: enforce user-id filtering at the query boundary, derive freshness from `source_signature`, and test with two users plus source changes.
- **Risk**: pushing too many bibliographic fields into first-class SQL schema would overcomplicate the slice.  
  **Mitigation**: keep the long-tail in `raw_metadata_json`, lift only the high-value searchable subset into DTOs and `searchable_metadata_text`.
- **Risk**: removing catalog semantic preview may look like lost functionality without explanation.  
  **Mitigation**: replace it with explicit catalog-scope messaging and a clear CTA toward personal-library full-text search after the user opens or adds a book.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | — | — |
