# Quickstart: Backend Service Decomposition and Transaction Boundary Cleanup

## Goal

Validate that the structural refactor of `admin.py` and `ingestion.py` preserves behavior while improving module boundaries and transaction clarity.

## Preconditions

- current branch: `016-backend-service-decomposition`
- backend virtual environment exists under `backend/.venv`
- the baseline stabilization slice is already complete or an equivalent green validation baseline exists

## Recommended Validation Order

Run from `backend/` after each major move cluster:

1. `./.venv/Scripts/python.exe -m pytest tests/test_admin_api.py tests/test_scan_worker.py -q`
2. `./.venv/Scripts/python.exe -m pytest tests/test_ingestion_metadata.py tests/test_ingestion_text.py tests/test_scan_worker.py -q`
3. `./.venv/Scripts/python.exe -m pytest tests/test_auth_api.py -q` for representative transaction-sensitive auth paths
4. final sweep: `./.venv/Scripts/python.exe -m pytest tests`

## Manual Review Checklist

### 1. Scan-job boundaries

- confirm `scan_jobs/` package exists;
- verify query, lifecycle, reconciliation, and DTO responsibilities are separated as planned;
- ensure `services/admin.py` is a thin compatibility/coordinator layer only.

### 2. Ingestion boundaries

- confirm `ingestion/` package exists;
- verify discovery/archive/extract/checkpoints/progress/upsert responsibilities are separated as planned;
- ensure `services/ingestion.py` acts as a thin compatibility/coordinator layer only.

### 3. Transaction boundaries

- inspect representative auth, scan lifecycle, and worker execution paths;
- verify commit/rollback responsibility is explicit in the use-case owner or helper policy.

## Completion Signal

This slice is ready only when:

- scan-job and ingestion regressions remain green;
- module responsibilities are visibly separated per the plan;
- checkpoint handling is clearly owned by the documented `checkpoints.py` boundary;
- no new queue/runtime/storage subsystem was added;
- representative transaction boundaries are easier to identify than in the pre-refactor state.
