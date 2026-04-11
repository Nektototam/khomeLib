# Implementation Plan: Backend Runtime Hardening, Readiness, and Observability

**Branch**: `[017-backend-runtime-hardening]` | **Date**: 2026-04-11 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `/specs/017-backend-runtime-hardening/spec.md`

## Summary

Усилить backend как реальный runtime после внутренних cleanup/decomposition шагов: сделать meaningful readiness checks, добавить correlation-aware logging для HTTP и worker flows, задокументировать operator-facing runtime policy и убрать наиболее очевидные operational footguns вокруг admin/worker surfaces. MVP этой фазы остаётся local-first и не требует внешней observability platform.

## Technical Context

**Language/Version**: Python 3.13  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Redis client, existing logging stack  
**Storage**: Existing DB/Redis/filesystem runtime unchanged  
**Testing**: pytest backend health/auth/admin/worker tests plus lightweight logging/readiness regression checks  
**Target Platform**: Local Windows dev, Linux/container runtime, single-node local-first deployment  
**Project Type**: Runtime hardening / observability slice for an existing FastAPI + worker backend  
**Performance Goals**: Liveness should remain cheap; readiness checks should stay bounded and fast enough for repeated orchestration probes; logging changes must not materially degrade request throughput  
**Constraints**: No new external telemetry stack; avoid logging sensitive content; keep local-first deployment simple; preserve existing endpoint contracts except where health/runtime surfaces are intentionally improved  
**Scale/Scope**: health routes, logging config/middleware, scan-job/worker diagnostics, runtime docs, representative admin/runtime boundedness

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Local-First and Privacy-First — ✅ PASS**: Observability stays local and must explicitly avoid leaking sensitive content.
- **II. Vertical Slices over Layer-Only Work — ✅ PASS**: Although infrastructure-heavy, this slice directly affects product reliability for backend, worker, and operator-facing runtime behavior.
- **III. Persisted Ingestion Truth — ✅ PASS**: No change to ingestion truth model.
- **IV. Contract-Driven, Test-Backed Delivery — ✅ PASS**: Health semantics and logging behavior are treated as explicit, testable contracts.
- **V. Simplicity, Observability, and Evolutionary Design — ✅ PASS**: The design intentionally stops short of a heavyweight tracing platform and focuses on practical, incremental runtime hardening.

**Post-design re-check**: Still fully aligned; this slice improves operational clarity without violating local-first or simplicity goals.

## Project Structure

### Documentation (this feature)

```text
specs/017-backend-runtime-hardening/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── health-readiness-contract.md
│   └── logging-correlation-policy.md
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── app/
│   ├── api/
│   │   └── routes/
│   │       └── health.py
│   ├── core/
│   │   ├── auth.py
│   │   ├── config.py
│   │   └── logging.py
│   ├── main.py
│   └── services/
│       ├── scan_worker.py
│       ├── scan_queue.py
│       └── ... representative admin/runtime services
├── README.md
└── tests/
    ├── test_health.py
    ├── test_logging_config.py
    ├── test_admin_api.py
    └── test_scan_worker.py
```

**Structure Decision**: Prefer lightweight additions — health checks, middleware/context propagation, and logging/config/docs updates — rather than introducing a new subsystem.

## Phase 0 Research Output

- Current `/health/live` and `/health/ready` endpoints return identical static `ok` responses and do not differentiate process liveness from dependency readiness.
- Existing logging is already centralized in `backend/app/core/logging.py`, making it the right place to extend structured context and correlation behavior incrementally.
- Scan-job and worker lifecycle already expose rich identifiers such as job IDs, which makes correlation-aware logging feasible without inventing a new identity model.
- Admin auth currently supports a session-preferred flow with Basic-auth fallback, so operator-facing runtime policy should clarify when that fallback is appropriate.

## Phase 1 Design Output

- Add dependency-aware readiness checks for DB and Redis, with explicit policy around optional dependencies.
- Add request correlation middleware/context and extend logging format/adapter behavior to include correlation IDs where available.
- Extend representative worker/admin logging to preserve job context and correlate where possible with request-triggered flows.
- Document auth fallback policy, readiness semantics, and degraded-runtime operator expectations in backend/runtime docs.

## Implementation Outcomes

- `backend/app/core/runtime_health.py` adds explicit DB/Redis probing and a shared readiness report surface.
- `backend/app/api/routes/health.py` now keeps `/health/live` lightweight and returns degraded `503` readiness responses with machine-readable dependency checks from `/health/ready`.
- `backend/app/core/logging.py` and `backend/app/main.py` now propagate `request_id` and `job_id` through a lightweight contextvars-based correlation model.
- Representative admin/worker paths (`backend/app/services/admin.py`, `backend/app/services/scan_worker.py`) now reuse the same correlation context for operator triage.
- Operator-facing runtime docs in `backend/README.md` and `infra/README.md` now describe readiness interpretation, admin auth fallback policy, and degraded-runtime diagnostics.

## Validation Outcomes

- Targeted runtime-hardening checks cover health semantics, correlation-aware logging, request-log privacy guards, worker/job correlation, admin auth fallback policy, and bounded admin-user pagination.
- Full backend validation completed successfully via `./.venv/Scripts/python.exe -m pytest tests` with `184 passed, 1 skipped` at implementation time.
- The slice introduces no mandatory external telemetry platform, tracing service, or cloud observability dependency for the baseline local-first runtime.
- Representative request logging remains allowlist-based: method, path, status, duration, request/job identifiers, and selected operational IDs only.

## Implementation Notes

1. **Keep liveness cheap**: never turn `/health/live` into a dependency fan-out endpoint.
2. **Define readiness policy explicitly**: decide which dependencies are mandatory for “ready” in this product’s baseline operating mode.
3. **Correlate without oversharing**: identifiers are useful; raw payloads and sensitive content are not.
4. **Reuse existing IDs**: request ID + job ID are enough for the MVP observability step.
5. **Favor pragmatic logging over full tracing**: the goal is triage and operational clarity, not enterprise telemetry completeness.

## Risks and Mitigations

- **Risk**: Readiness semantics become too strict and mark the backend unready in scenarios the product still considers serviceable.  
  **Mitigation**: explicitly define baseline operating mode and keep optional dependencies out of hard readiness unless justified.

- **Risk**: Correlation-aware logging accidentally logs too much user context.  
  **Mitigation**: whitelist identifiers and operational metadata only.

- **Risk**: Middleware/logging changes create noisy diffs or subtle formatting regressions.  
  **Mitigation**: keep the logging extension centralized in existing logging/config layers.

- **Risk**: Runtime hardening expands into a full metrics/tracing platform decision.  
  **Mitigation**: declare non-goals clearly for this slice.

## Complexity Tracking

This slice adds bounded readiness checks, request correlation context, and runtime policy docs. That is acceptable complexity because it directly improves diagnosability and operational safety without introducing a new platform dependency.
