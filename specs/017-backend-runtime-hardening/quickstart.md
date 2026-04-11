# Quickstart: Backend Runtime Hardening, Readiness, and Observability

## Goal

Validate that runtime hardening improves operator visibility through meaningful readiness and correlation-aware logging without adding heavyweight external telemetry requirements.

## Preconditions

- current branch: `017-backend-runtime-hardening`
- backend virtual environment exists under `backend/.venv`
- backend can run against a reachable DB and Redis for the healthy-path smoke

## Validation Commands

Run from `backend/`:

- `./.venv/Scripts/python.exe -m pytest tests/test_health.py tests/test_logging_config.py tests/test_scan_worker.py -q`
- `./.venv/Scripts/python.exe -m pytest tests/test_auth_guards.py tests/test_admin_users_api.py tests/test_admin_api.py -q`
- final sweep: `./.venv/Scripts/python.exe -m pytest tests`

## Manual Smoke Flow

### 1. Healthy liveness/readiness

- start backend with reachable DB and Redis;
- call `/api/v1/health/live` and confirm it stays lightweight;
- call `/api/v1/health/ready` and confirm dependency-aware readiness reports healthy status.

### 2. Degraded readiness

- simulate or configure one critical dependency outage (DB or Redis);
- call `/api/v1/health/ready`;
- confirm the backend reports not-ready/degraded state with machine-readable diagnostics.

### 3. Correlation-aware logging

- trigger a representative API request;
- confirm request logs carry a request correlation identifier;
- trigger a representative admin-driven scan job or worker-visible action;
- confirm logs include job context and, where available, correlation linkage.

### 4. Privacy-safe logging

- confirm representative logs contain identifiers and runtime metadata only;
- confirm request bodies/content excerpts are not logged as part of the new observability flow.

### 5. Admin auth fallback policy

- review the operator-facing auth documentation and configuration guidance;
- confirm it explains when session-preferred admin auth is expected and when Basic-auth fallback is still acceptable;
- verify the documented policy matches the runtime semantics exposed by the hardened backend configuration.

## Completion Signal

This slice is ready only when:

- liveness and readiness have distinct operational semantics;
- degraded readiness is diagnosable through the response contract and docs;
- representative HTTP and worker flows are correlatable in logs;
- admin auth fallback policy is documented in operator-facing terms and matches the agreed runtime stance;
- no mandatory external telemetry platform was introduced.
