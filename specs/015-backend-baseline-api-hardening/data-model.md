# Data Model: Backend Baseline Stabilization and API Contract Hardening

## Overview

This slice does not introduce a new persistence model. Its primary "data model" is the contract model for reusable pagination and structured API errors, plus the normalized route dependency signature pattern.

## Entities / Contract Models

### 1. `PaginationParams`

**Purpose**: reusable validated query-parameter contract for representative list endpoints.

**Suggested fields**:

- `limit` — integer, default `20`, bounded to a documented maximum (initial recommendation: `100`)
- `offset` — integer, default `0`, bounded at `>= 0`

**Rules**:

- list endpoints in the initial scope should use a shared validation surface instead of repeating ad hoc `limit`/`offset` arguments;
- admin list endpoints that intentionally want a higher default may still reuse the same bounds while overriding the default value only when necessary.

### 2. `StructuredErrorResponse`

**Purpose**: normalized JSON envelope for representative API errors.

**Shape**:

- `error.code` — machine-readable identifier or symbolic category
- `error.message` — stable human-readable message
- `error.details` — optional structured metadata map

**Rules**:

- preserving HTTP status code semantics is part of the contract;
- representative endpoints in this slice should return the shared envelope rather than raw string-only payloads.

### 3. `RouteDependencySignature`

**Purpose**: normalized pattern for FastAPI endpoint dependencies.

**Expected form**:

- required dependency arguments are declared as required parameters, not nullable defaults;
- examples: `db: DbSession`, `current_user: CurrentUser`

**Rules**:

- use nullable defaults only when `None` is a real business-level possibility;
- the mechanical cleanup should not change dependency override behavior in tests.

## Validation Rules

- versioning-related baseline assertions must align with the canonical product version manifest rather than stale hardcoded historical values;
- pagination validation must reject oversized `limit` values using the shared contract;
- structured errors must preserve existing status codes for representative routes in scope;
- this slice must not introduce new DB schema entities or migrations.

## Non-Goals

- no new database tables or persisted entities;
- no service decomposition or transaction-boundary redesign;
- no new runtime subsystem beyond reusable API contract primitives.
