# Contract: Representative Transaction Boundary Policy

## Purpose

Define the expected transaction-boundary behavior for the representative orchestration paths covered by spec `016-backend-service-decomposition`.

## Policy

### 1. One orchestration owner per write-heavy use-case

A representative write-heavy use-case should have one clear orchestration owner responsible for commit/rollback behavior.

### 2. Helper functions should not hide commit ownership casually

Supporting helpers may mutate state or prepare values, but commit ownership should remain legible from the use-case entry point.

### 3. Representative paths in scope

- auth register/login/session revoke
- scan job enqueue/resume/pause/cancel/archive
- worker scan execution path
- one additional write-heavy service path chosen during implementation

## Compatibility Rules

- this slice does not require a full repository/unit-of-work architecture rewrite;
- current REST and worker semantics must remain unchanged;
- if a transaction helper is introduced, it must clarify ownership rather than obscure it.

## Non-Goals

- no global transaction abstraction rollout across every backend service in this slice;
- no new queue, worker framework, or persistence model.
