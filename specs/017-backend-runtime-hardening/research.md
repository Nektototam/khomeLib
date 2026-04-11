# Research: Backend Runtime Hardening, Readiness, and Observability

## Decision 1: Keep liveness cheap and make readiness dependency-aware

- **Decision**: `/health/live` should remain a lightweight process-health signal, while `/health/ready` should reflect dependency-aware runtime readiness.
- **Baseline mandatory readiness dependencies**:
  - database connectivity
  - Redis connectivity for the agreed backend operating mode
- **Rationale**:
  - identical liveness/readiness endpoints provide little operational value;
  - the backend already relies on DB + Redis for important operator-visible behavior.
- **Alternatives considered**:
  - **Make readiness static `ok`** — rejected as operationally weak.
  - **Probe every optional subsystem including AI providers** — rejected as too strict for the baseline runtime.

## Decision 2: Use request correlation IDs plus existing job IDs for observability

- **Decision**: Introduce request-level correlation IDs for HTTP flows and reuse existing job IDs for worker-side correlation where possible.
- **Rationale**:
  - this delivers a large operational benefit without a heavyweight tracing platform;
  - the project already has meaningful scan-job identifiers that can anchor worker diagnostics.
- **Alternatives considered**:
  - **Full distributed tracing rollout** — rejected as outside the scope and complexity budget of this slice.

## Decision 3: Logging improvements must remain privacy-first

- **Decision**: Correlation-aware logs should include identifiers and operational metadata, but not request bodies, content excerpts, or other sensitive library/user payloads.
- **Rationale**:
  - the constitution explicitly prioritizes local-first and privacy-first behavior;
  - richer observability should improve diagnostics without increasing accidental data exposure.

## Decision 4: Clarify admin auth fallback as operator policy, not hidden behavior

- **Decision**: Document when Basic-auth fallback is acceptable and when session-preferred mode should dominate in hardened environments.
- **Rationale**:
  - the code already supports a fallback path;
  - runtime hardening is incomplete if the operator cannot tell which auth mode is expected.

## Decision 5: Avoid mandatory external telemetry dependencies

- **Decision**: This slice should not add a required external observability platform, tracing service, or cloud telemetry dependency.
- **Rationale**:
  - the product is local-first and single-deployment oriented;
  - request correlation, readiness diagnostics, and better runtime docs provide enough value for this stage.
