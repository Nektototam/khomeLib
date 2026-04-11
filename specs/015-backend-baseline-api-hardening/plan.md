# Implementation Plan: Backend Baseline Stabilization and API Contract Hardening

**Branch**: `[015-backend-baseline-api-hardening]` | **Date**: 2026-04-11 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `/specs/015-backend-baseline-api-hardening/spec.md`

## Summary

Привести backend в clean starting state перед более глубоким refactor roadmap: восстановить зелёный и воспроизводимый validation baseline, выровнять FastAPI route dependency signatures, ввести bounded reusable pagination contract и начать использовать единый structured error response для выбранного initial endpoint scope. Фаза должна менять в первую очередь discipline и interface consistency, а не доменную логику scan/auth/catalog.

## Technical Context

**Language/Version**: Python 3.13  
**Primary Dependencies**: FastAPI, Pydantic v2, SQLAlchemy 2, pytest, Ruff  
**Storage**: PostgreSQL/SQLite unchanged; DB schema changes are out of scope  
**Testing**: `backend/.venv/Scripts/python.exe -m pytest tests`, `backend/.venv/Scripts/python.exe -m ruff check .` or explicitly agreed lint scope  
**Target Platform**: Local Windows dev and container-friendly backend runtime  
**Project Type**: Existing FastAPI backend stabilization slice  
**Performance Goals**: No measurable regression in existing API response semantics; pagination limits should cap pathological oversized requests  
**Constraints**: Preserve public behavior as much as possible; no schema migration; no scan/worker logic rewrite in this step; minimize diff size in route modules  
**Scale/Scope**: Route-layer cleanup and validation hardening across backend API modules

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: No cloud dependency or runtime architecture shift is introduced.
- **II. Vertical Slices over Layer-Only Work — ⚠️ ACCEPTED PREPARATORY EXCEPTION**: This slice is intentionally infrastructure-heavy, but it is explicitly a prerequisite stabilization pass required before later vertical refactor slices. It remains bounded and directly improves API/client behavior.
- **III. Persisted Ingestion Truth — ✅ PASS**: No change to ingestion/storage truth model.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: The slice is centered on validation discipline and explicit HTTP contracts.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The work reduces ambiguity in API and code structure without introducing a new framework.

**Post-design re-check**: Still acceptable as a bounded preparatory slice because it reduces risk for all following refactor steps.

## Project Structure

### Documentation (this feature)

```text
specs/015-backend-baseline-api-hardening/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api-error-envelope.md
│   └── pagination-contract.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       ├── admin.py
│   │       ├── auth.py
│   │       ├── content_files.py
│   │       ├── content_items.py
│   │       ├── me.py
│   │       ├── opds.py
│   │       ├── search.py
│   │       └── storage_roots.py
│   ├── schemas/
│   │   └── common.py
│   └── main.py
└── tests/
    ├── conftest.py
    ├── test_health.py
    ├── test_versioning.py
    └── ... representative route tests
```

**Structure Decision**: Keep the slice intentionally narrow and route-centric. Use shared schema/util contracts instead of introducing a large new abstraction layer in the same phase.

## Phase 0 Research Output

- The current backend suite has one known failing versioning test caused by outdated expectation (`0.1.0` vs current `0.9.3`), making baseline stabilization a concrete prerequisite rather than theoretical cleanup.
- Current route modules consistently use the pattern `db: DbSession = None` / `current_user: CurrentUser = None`; this is widespread enough to justify a coordinated cleanup pass.
- `backend/app/schemas/common.py` already defines `ErrorResponse` and `ErrorDetails`, so the preferred path is to standardize usage instead of inventing a new error schema.
- Pagination parameters are currently repeated ad hoc across multiple route modules and often lack explicit upper bounds.

## Phase 1 Design Output

- Introduce one reusable pagination model or dependency surface in `backend/app/schemas/common.py` (or adjacent API contract module) and adopt it in representative list endpoints first.
- Introduce one centralized exception-to-response mapping path for the selected route scope, reusing the existing `ErrorResponse` schema.
- Update route dependency signatures to reflect required dependencies honestly while preserving test overrides and endpoint behavior.
- Document agreed validation commands and any intentional lint-scope policy in backend documentation.

## Implementation Notes

1. **Fix the baseline first**: do not start route/interface cleanup while the suite is already red for unrelated reasons.
2. **Prefer representative rollout over blanket rewrite**: standardize pagination and structured errors first on the most important/admin + user-facing endpoints, then expand if the pattern proves safe.
3. **Preserve status codes**: this slice should normalize envelope shape and validation discipline, not silently rewrite business semantics.
4. **Keep DI cleanup mechanical**: route dependency signature changes should be mostly syntax-level cleanup backed by existing tests.
5. **Minimize surprise in lint policy**: if Alembic history stays noisy, decide explicitly whether to reformat it or scope lint away from historical migrations rather than leaving the team guessing.

## Risks and Mitigations

- **Risk**: Structured error cleanup may accidentally break frontend expectations if payload shape changes too broadly.  
  **Mitigation**: start with representative endpoints, preserve status codes/messages where possible, and add regression coverage.

- **Risk**: Broad route signature edits may create unnecessary merge conflicts with parallel feature work.  
  **Mitigation**: batch edits predictably by module and keep changes mechanical.

- **Risk**: Lint cleanup can balloon if historical migrations are included uncritically.  
  **Mitigation**: make an explicit lint-scope decision early in the phase.

- **Risk**: Trying to solve transaction policy or service decomposition in the same slice will expand scope dangerously.  
  **Mitigation**: keep this phase focused on baseline and HTTP contract discipline only.

## Complexity Tracking

No new runtime subsystem is introduced. The only accepted complexity is a small increase in shared API contract utilities, offset by reduced duplication across routes.
