# Data Model: Backend Service Decomposition and Transaction Boundary Cleanup

## Overview

This slice does not add a new persistence model. Its primary "data model" is the responsibility map for the new service subpackages and the policy model for transaction boundaries on representative orchestration paths.

## Module Boundary Model

### `scan_jobs/` subpackage

**Purpose**: isolate scan-job logic into explicit operational zones.

**Suggested modules**:

- `dto.py` — DTO mapping and presentation helpers
- `queries.py` — list/get/query helpers for scan jobs and ingest events
- `lifecycle.py` — enqueue/resume/pause/cancel/archive transitions
- `reconciliation.py` — stale/orphan/duplicate/control reconciliation

### `ingestion/` subpackage

**Purpose**: isolate ingestion logic into explicit processing zones.

**Suggested modules**:

- `discovery.py` — file-system traversal and supported-file discovery
- `archive.py` — archive member traversal and fast-skip logic
- `extractors.py` — metadata/text extraction helpers
- `checkpoints.py` — checkpoint normalization/building
- `progress.py` — heartbeat/progress persistence helpers
- `upsert.py` — content file/item upsert and missing-file reconciliation

## Transaction Boundary Model

### Transaction Owner

A representative write-heavy use-case should have one clear owner of commit/rollback responsibility.

### Representative boundaries

| Path | Preferred Boundary Owner |
|------|--------------------------|
| auth register/login/session revoke | orchestration-level auth function |
| scan job enqueue/resume/cancel | lifecycle use-case function |
| worker scan execution | worker orchestration path |
| one extra write-heavy path | local use-case function in that domain |

## Compatibility Facade Rules

- original modules (`admin.py`, `ingestion.py`) may remain as thin facades during the transition;
- facades should coordinate imports and compatibility, not continue to accumulate new logic;
- the long-term target is clear subpackage ownership for the moved responsibilities.

## Validation Rules

- no new queue/framework/storage subsystem may be introduced by this slice;
- external REST and worker behavior must stay compatible with existing tests;
- moved functions must remain discoverable through the responsibility map above.
