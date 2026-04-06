# Implementation Plan: Reader Export Conversion

**Branch**: `[014-reader-export-conversion]` | **Date**: 2026-04-06 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/014-reader-export-conversion/spec.md`

## Summary

Расширить текущий file-download flow до conversion-aware export workflow для внешних ридеров, сохранив существующий `GET /api/v1/content-files/{id}/download` как canonical original-file path. MVP-реализация должна дать пользователю compact format picker, поддерживаемые original/converted offers и локально сгенерированные reusable export-артефакты для text-first источников. Технически фича опирается на shared runtime artifact cache, явную `source -> target` matrix и локальный CLI-конвертер `calibre` (`ebook-convert`) с MVP-таргетами `EPUB` как universal export и `AZW3` как direct Kindle sideload profile; `MOBI` остаётся legacy/backlog option, а не основной продуктовой целью.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.8.3, Node.js 22+  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Alembic, Pydantic, psycopg3, Next.js 16 App Router, React 19, Vitest, pytest, plus external host/container CLI dependency `calibre` (`ebook-convert`) for conversion  
**Storage**: PostgreSQL for metadata/state, filesystem runtime cache under `data/runtime` for generated export artifacts, existing `content_files` and `storage_roots` as source-of-truth for original downloadable sources  
**Testing**: pytest backend API/integration tests, Vitest frontend integration tests, manual smoke for catalog detail download/export flow, optional worker-smoke if async offload is added later  
**Target Platform**: Local Windows development, Linux/container runtime, desktop browser UI, external e-readers such as Kindle/Kobo/PocketBook consuming downloaded artifacts  
**Project Type**: Full-stack web application (FastAPI backend + Next.js frontend) with worker-ready runtime  
**Performance Goals**: cached offer lookup ≤ 150 ms p95; cache-hit converted download starts with latency comparable to original download; uncached MVP conversion for typical text-first books should finish within a bounded local timeout (target ≤ 15 s for common FB2/EPUB/TXT inputs) or fail clearly without hanging the request  
**Constraints**: Local-first and privacy-first; original download path must remain intact; no mandatory cloud conversion service; archive-backed files must remain supported; generated artifacts must not be stored as DB blobs; UI should stay compact and distinguish `original` vs `converted` without verbose service text  
**Scale/Scope**: Small trusted home-library deployment with tens of thousands of catalog items, low concurrent conversion activity, and a small number of repeated export requests for popular books/devices

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: Conversion stays fully local, uses host/container tooling, and does not require remote processing or external storage.
- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: The feature spans backend metadata/contracts, runtime artifact storage, frontend download UX, and operational observability.
- **III. Persisted Ingestion Truth — ✅ PASS**: Original `content_files` remain the operational source of truth; converted outputs are explicit derived runtime artifacts tied back to source signatures rather than ad hoc temporary streams.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: Plan introduces explicit offer/export/download contracts plus backend/frontend automated coverage for supported, unsupported, and cache-reuse paths.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: MVP chooses a small synchronous-on-demand path with persisted cache metadata, while keeping status-bearing contracts compatible with future worker offload.

**Post-design re-check**: Still ✅ PASS. The design keeps complexity bounded by reusing current download surfaces, runtime data directories, and source-file semantics instead of inventing a separate content-distribution subsystem.

## Project Structure

### Documentation (this feature)

```text
specs/014-reader-export-conversion/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── download-exports.openapi.yaml
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       ├── content_files.py
│   │       └── opds.py
│   ├── models/
│   │   ├── content_file.py
│   │   └── content_file_export.py            # planned
│   ├── schemas/
│   │   ├── content_items.py
│   │   └── content_files.py                  # planned
│   ├── services/
│   │   ├── content_files.py
│   │   └── content_exports.py                # planned
│   └── core/
│       └── config.py
├── alembic/
│   └── versions/
└── tests/
    ├── test_content_items_api.py
    ├── test_opds_api.py
    └── test_download_exports_api.py          # planned

frontend/
├── components/
│   └── catalog/
│       └── content-item-files.tsx
├── lib/
│   ├── api/
│   │   └── content-items.ts
│   ├── server/
│   │   └── content-items.ts                  # planned/updated if needed
│   └── types/
│       └── content-items.ts
└── tests/
    └── integration/
        └── content-item-detail.spec.ts
```

**Structure Decision**: Выбран full-stack web-application slice без обязательного worker-first дизайна в MVP. Backend отвечает за offer discovery, artifact preparation и stable download contracts, frontend — за compact format-selection UX, а worker остаётся предусмотренным follow-up маршрутом, если синхронная генерация окажется недостаточной для тяжёлых файлов.

## Phase 0 Research Output

- **Conversion engine**: primary MVP engine — `calibre` CLI `ebook-convert`, потому что он поддерживает входные форматы `FB2`, `EPUB`, `TXT` и выходы `EPUB`, `AZW3`, `MOBI`, а также device output profiles including Kindle/Kobo-class devices.
- **Kindle strategy**: user-facing Kindle-friendly path should prefer `EPUB` for Send to Kindle compatibility and `AZW3` for direct USB/sideload delivery. `MOBI` is explicitly treated as legacy compatibility, not as the primary Kindle target.
- **Execution model**: first implementation should synchronously prepare text-first exports on demand with bounded timeout, persist artifact metadata/cache, and expose status-bearing contracts that can later move generation into the worker without changing the UX model.
- **Artifact storage policy**: converted files should live in shared runtime cache under `data/runtime/exports/...`, not in PostgreSQL blobs and not in user-scoped personal artifact directories.
- **API shape**: keep original `download` endpoint untouched; add explicit discovery and export-preparation surfaces so the UI can show supported/unsupported offers before the user clicks.

## Phase 1 Design Output

- `data-model.md` defines a shared `ContentFileExportArtifact` tied to `content_file_id + source_signature + target_format + delivery_profile`, plus transient `DownloadOffer` DTOs for UI/API.
- `contracts/download-exports.openapi.yaml` documents three surfaces: original download, export-offer discovery, and export-artifact preparation/download.
- `quickstart.md` describes local prerequisites (`calibre` availability), sample smoke flow on a known `fb2` or `txt` book, and validation expectations for original vs converted downloads.
- Export cache is modeled as source-scoped and shared across users because converted downloads are source-derived distribution artifacts, not user-personalized reader copies.

## Implementation Notes

1. **Preserve original semantics first**: existing `GET /api/v1/content-files/{id}/download` stays the canonical original-file path and remains the target for OPDS acquisition until/unless export-specific acquisition rules are added explicitly.
2. **Introduce explicit offer discovery**: the UI needs a discovery endpoint returning `original` and `converted` offers with availability status, labels, and reasons for unsupported options before the user starts an export.
3. **Use a shared source-signature cache**: export reuse should key off `content_file_id`, `source_signature`, `target_format`, and `delivery_profile`, preventing stale artifacts from being returned after rescans or file replacements.
4. **Scope MVP to text-first inputs**: initial matrix should target `fb2`, `epub`, and `txt` inputs, including archive-backed files after safe materialization to a local temp workspace.
5. **Prefer EPUB 2 for broad compatibility**: universal EPUB output should default to the most broadly compatible profile unless a source requires EPUB 3-specific semantics.
6. **Treat Kindle as two delivery modes**: `EPUB` for Send to Kindle and `AZW3` for direct download/sideload. Do not market `MOBI` as the main recommendation.
7. **Prepare for worker migration without requiring it now**: contracts should include status fields (`ready`, `pending`, `error`, `unsupported`, `stale`) even if MVP generation is synchronous, so heavier conversions can later be offloaded cleanly.
8. **Keep observability explicit**: conversion failures should produce structured status/error data and operator-readable traces, not only HTTP 500 responses.

## Risks and Mitigations

- **Risk**: Calibre is an external system dependency and may be absent on developer or container environments.  
  **Mitigation**: model converter availability explicitly, return supported/unsupported statuses cleanly, and make CLI path/configuration part of runtime setup docs.

- **Risk**: Archive-backed sources need temporary materialization before CLI conversion.  
  **Mitigation**: standardize a temp extraction workspace and clean it up after conversion, while keeping original archive-member download untouched.

- **Risk**: Synchronous conversion may be too slow for some books or constrained hosts.  
  **Mitigation**: use bounded conversion timeout in MVP, cache successful artifacts, and keep response/status model compatible with worker-backed async preparation.

- **Risk**: Users may equate “Kindle-friendly” with `MOBI`, producing mismatched expectations.  
  **Mitigation**: label offers by delivery mode (`EPUB для Send to Kindle`, `AZW3 для прямой загрузки`) and avoid surfacing `MOBI` as the main recommendation.

- **Risk**: Export cache may silently drift from source state after rescans.  
  **Mitigation**: validate `source_signature` on every reuse and mark stale artifacts invalid when signatures diverge or source availability changes.

- **Risk**: UI could become cluttered if every format/status is dumped into the catalog detail page.  
  **Mitigation**: keep one compact primary action with a short chooser/list, hide unsupported technical detail behind concise status copy, and preserve user preference for minimal service text.

## Complexity Tracking

No constitution violations or complexity exceptions identified for this slice.
