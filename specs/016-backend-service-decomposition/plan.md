# Implementation Plan: Backend Service Decomposition and Transaction Boundary Cleanup

**Branch**: `[016-backend-service-decomposition]` | **Date**: 2026-04-11 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `/specs/016-backend-service-decomposition/spec.md`

## Summary

Разрезать самые тяжёлые backend service modules (`admin.py` и `ingestion.py`) на более узкие подмодули, сохранив существующий публичный API и worker contract, а также сделать transaction boundaries для representative orchestration paths более явными. Это structural refactor slice без нового runtime framework и без изменения доменных возможностей продукта.

## Technical Context

**Language/Version**: Python 3.13  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, pytest  
**Storage**: PostgreSQL/SQLite unchanged; no new schema model required for the slice  
**Testing**: Existing backend scan/worker/ingestion/auth tests plus targeted transaction regression checks  
**Target Platform**: Existing FastAPI + worker backend on Windows dev / Linux containers  
**Project Type**: Internal backend architecture refactor  
**Performance Goals**: No material runtime regression in scan/ingestion paths; any helper indirection should be negligible compared with I/O-heavy workloads  
**Constraints**: Preserve public API and worker semantics; avoid a big-bang rewrite; avoid introducing a new queue/task framework; keep diffs reviewable  
**Scale/Scope**: `backend/app/services/admin.py`, `backend/app/services/ingestion.py`, representative transaction-heavy service paths

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: No cloud/runtime locality change.
- **II. Vertical Slices over Layer-Only Work — ⚠️ ACCEPTED PREPARATORY EXCEPTION**: This is an architecture slice, but it directly enables safer future vertical delivery around scan, ingestion, and worker runtime.
- **III. Persisted Ingestion Truth — ✅ PASS**: No change to persisted truth model.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: The slice preserves external contracts and leans on regression tests.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The goal is to reduce complexity and make transaction semantics more explicit without introducing a new framework.

**Post-design re-check**: Still acceptable as a bounded structural slice because it reduces coupling in the project’s most operationally critical backend areas.

## Project Structure

### Documentation (this feature)

```text
specs/016-backend-service-decomposition/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── transaction-policy.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── services/
│   │   ├── admin.py                         # compatibility wrapper/coordinator, reduced scope
│   │   ├── ingestion.py                     # compatibility wrapper/coordinator, reduced scope
│   │   ├── scan_jobs/
│   │   │   ├── __init__.py
│   │   │   ├── dto.py
│   │   │   ├── lifecycle.py
│   │   │   ├── queries.py
│   │   │   └── reconciliation.py
│   │   └── ingestion/
│   │       ├── __init__.py
│   │       ├── archive.py
│   │       ├── checkpoints.py
│   │       ├── discovery.py
│   │       ├── extractors.py
│   │       ├── progress.py
│   │       └── upsert.py
│   └── core/
│       └── transactions.py                  # optional lightweight helper
└── tests/
    ├── test_admin_api.py
    ├── test_scan_worker.py
    ├── test_ingestion_metadata.py
    ├── test_ingestion_text.py
    └── test_auth_api.py / other representative transaction-sensitive tests
```

**Structure Decision**: Use subpackages under `services/` for the two heaviest domains while optionally preserving thin compatibility imports in the original module paths to reduce churn.

## Phase 0 Research Output

- `backend/app/services/admin.py` currently mixes lifecycle transitions, reconciliation, query helpers, DTO mapping, queue integration, and archive/history operations.
- `backend/app/services/ingestion.py` currently mixes discovery, archive traversal, extraction, progress/checkpoint persistence, file upsert logic, and missing-file reconciliation.
- Existing tests around scan jobs and worker lifecycle are strong enough to support behavior-preserving structural refactor if changes are done in small steps.
- Commit/rollback usage is currently spread across many services; the highest payoff comes from making policy explicit first on representative use-cases rather than trying to solve all modules at once.

## Phase 1 Design Output

- Introduce `scan_jobs/` subpackage with dedicated modules for lifecycle, reconciliation, queries, and DTO mapping.
- Introduce `ingestion/` subpackage with dedicated modules for discovery, archive, extractors, checkpoints/progress, and upsert/reconcile responsibilities.
- Keep thin compatibility facades in `services/admin.py` and `services/ingestion.py` initially if needed to preserve import stability.
- Add a lightweight transaction helper or explicit policy notes for representative paths such as auth session creation, scan job enqueue/resume, and worker scan execution.

## Implementation Notes

1. **Move by responsibility, not alphabetically**: start with the most internally coherent function groups.
2. **Preserve imports incrementally**: compatibility wrappers are acceptable to keep diffs safer and avoid breaking many call sites at once.
3. **Treat transaction cleanup as explicit policy work**: aim for clarity first, not abstract cleverness.
4. **Do not rewrite scan semantics**: pause/cancel/stale/orphan behavior is operationally sensitive and should stay behavior-compatible.
5. **Prefer test-backed relocation**: move a cluster of functions, run tests, then continue.

## Risks and Mitigations

- **Risk**: Large file moves create noisy diffs and mask behavioral changes.  
  **Mitigation**: relocate code in coherent clusters and keep compatibility facades until the move is proven safe.

- **Risk**: Cyclic imports may appear once functions are redistributed.  
  **Mitigation**: design submodules around one-way dependencies and keep shared helpers in narrowly scoped utility modules.

- **Risk**: Transaction cleanup may overreach into a full architectural rewrite.  
  **Mitigation**: confine the slice to representative paths and explicit policy/helper introduction.

- **Risk**: Worker/runtime semantics regress in subtle ways despite no API contract changes.  
  **Mitigation**: lean heavily on scan worker, admin API, and ingestion regression suites after each move.

## Complexity Tracking

This slice introduces two service subpackages and optionally one lightweight transaction helper. This is justified complexity because it replaces concentrated monolith modules with explicit, navigable domain boundaries.
