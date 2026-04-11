# Data Model: Backend Runtime Hardening, Readiness, and Observability

## Overview

This slice does not add a new persistence layer. Its primary "data model" is the runtime contract model for health probes, correlation context, and operator-visible hardening policy.

## Entities / Contract Models

### 1. `ReadinessProbeResponse`

**Purpose**: machine-readable response describing whether the backend is operationally ready.

**Suggested fields**:

- `status` — overall readiness status (`ok`, `degraded`, `error` or equivalent project-approved shape)
- `service`
- `version`
- `timestamp`
- `checks` — map of dependency names to summarized readiness states

**Rules**:

- readiness should distinguish per-dependency outcomes from overall process liveness;
- diagnostics should be useful for operator triage without exposing secrets.

### 2. `RequestCorrelationContext`

**Purpose**: request-scoped identifier and metadata used to correlate log events.

**Suggested fields**:

- `request_id`
- `path`
- `method`
- optional `user_id`/session-derived metadata only if already safe and available

### 3. `JobCorrelationContext`

**Purpose**: worker/admin-visible context used to correlate job-related logs.

**Suggested fields**:

- `job_id`
- `storage_root_id` or equivalent operational identifiers where relevant
- optional associated `request_id` if available through the control path

### 4. `RuntimeHardeningPolicy`

**Purpose**: documented operator-facing policy for readiness semantics, auth fallback, and logging hygiene.

**Suggested sections**:

- baseline readiness dependencies
- liveness vs readiness semantics
- admin auth fallback guidance
- logging allowlist / prohibited payloads

## Validation Rules

- liveness must remain lightweight and independent of heavy dependency fan-out;
- readiness must probe only the dependencies required for the agreed baseline operating mode;
- correlation-aware logging must not serialize request bodies, content excerpts, or similar sensitive payloads;
- no external telemetry platform dependency may become mandatory in this slice.
