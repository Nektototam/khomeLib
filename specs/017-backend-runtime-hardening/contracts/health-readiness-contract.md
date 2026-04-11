# Contract: Health and Readiness Semantics

## Purpose

Define the operational contract for liveness and readiness in spec `017-backend-runtime-hardening`.

## Liveness

### Endpoint

- `GET /api/v1/health/live`

### Semantics

- proves the backend process is alive;
- must remain lightweight;
- must not fail because a heavy optional subsystem is unavailable.

## Readiness

### Endpoint

- `GET /api/v1/health/ready`

### Semantics

- proves the backend is ready for the agreed baseline operating mode;
- should check required runtime dependencies such as DB and Redis;
- should return machine-readable diagnostics for operator triage.

## Suggested response shape

```json
{
  "status": "ok",
  "service": "Аристотель API",
  "version": "0.9.3",
  "timestamp": "2026-04-11T12:00:00Z",
  "checks": {
    "database": {"status": "ok"},
    "redis": {"status": "ok"}
  }
}
```

## Non-Goals

- no requirement to include every optional subsystem in hard readiness;
- no requirement for external monitoring platform integration in this slice.
