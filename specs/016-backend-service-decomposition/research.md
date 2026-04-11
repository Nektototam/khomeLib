# Research: Backend Service Decomposition and Transaction Boundary Cleanup

## Decision 1: Decompose `admin.py` by scan-job responsibility, not by file size alone

- **Decision**: The first service split should introduce a `scan_jobs/` subpackage organized around responsibilities: DTO/query helpers, lifecycle transitions, and reconciliation.
- **Rationale**:
  - the current module mixes multiple operational concerns that evolve at different speeds;
  - responsibility-based extraction reduces cognitive load more effectively than arbitrary chunking.
- **Alternatives considered**:
  - **Keep one big file and add comments** — rejected as insufficient for long-term maintainability.
  - **Split by CRUD vs non-CRUD only** — rejected because reconciliation/lifecycle boundaries matter more than generic CRUD labels.

## Decision 2: Decompose `ingestion.py` around discovery/archive/extract/progress/upsert boundaries

- **Decision**: The ingestion split should follow the existing logical strata already visible in the code: discovery, archive handling, extractors, checkpoints/progress, and upsert/reconcile responsibilities.
- **Rationale**:
  - these areas already behave like subdomains;
  - they are exercised by different tests and change for different reasons.
- **Alternatives considered**:
  - **Separate by file format only** — rejected because it would leave progress/upsert concerns still tangled.
  - **Rewrite ingestion from scratch** — rejected as too risky for a behavior-preserving slice.

## Decision 3: Use thin compatibility facades during the transition

- **Decision**: `backend/app/services/admin.py` and `backend/app/services/ingestion.py` may temporarily remain as thin compatibility/coordinator layers while logic moves into subpackages.
- **Rationale**:
  - this keeps import churn reviewable;
  - it reduces the risk of breaking many call sites in one step.
- **Alternatives considered**:
  - **Hard cut to new imports everywhere at once** — rejected as high-noise and high-risk.

## Decision 4: Clarify transaction boundaries on representative orchestration paths first

- **Decision**: This slice should make transaction semantics explicit first on representative write-heavy paths rather than forcing a whole-project unit-of-work rewrite.
- **Initial representative scope**:
  - auth session creation / revoke
  - scan job enqueue/resume/cancel paths
  - worker scan execution path
  - one additional write-heavy service path such as content export or personal content
- **Rationale**:
  - the biggest value comes from making commit ownership and rollback behavior legible on the most important flows;
  - a narrow policy/helper can improve clarity without framework churn.
- **Alternatives considered**:
  - **Adopt a full repository + UoW architecture now** — rejected as overkill for this slice.

## Decision 5: Preserve public API and worker semantics as a hard constraint

- **Decision**: The decomposition is structural only; it must preserve REST payloads, worker queue semantics, scan status behavior, and regression-test expectations.
- **Rationale**:
  - scan/worker behavior is operationally sensitive;
  - this slice should reduce risk, not trade one kind of complexity for another.
