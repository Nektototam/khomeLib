# Contract: Version management task workflow

## Overview

This feature introduces repository-level task commands for managing and validating product versioning from the canonical root `version.json` manifest.

## Task: `task version:show`

### Purpose

Display the current product version and all declared version surfaces from the manifest in a human-readable report.

### Inputs

- none

### Required behavior

- read root `version.json`
- validate manifest structure before rendering output
- print current `productVersion`
- list all declared version surfaces
- clearly distinguish:
  - auto-synced product-version surfaces
  - validation-only release surfaces
- include backend runtime and GUI-visible version alignment in the rendered report when those surfaces are declared

### Failure behavior

- return non-zero if `version.json` is missing or invalid
- return non-zero if duplicate or malformed surface descriptors are declared

## Task: `task version:set VERSION=<semver>`

### Purpose

Synchronize the next product version into the canonical manifest and all declared product-version surfaces.

### Inputs

- required variable: `VERSION`

### Required behavior

- reject missing or malformed SemVer values
- update root `version.json.productVersion`
- update only declared `sync` surfaces
- report every updated, unchanged, skipped, or failed surface
- leave validation-only surfaces untouched

### Forbidden behavior

- must not rewrite API namespaces automatically
- must not rewrite Alembic head or migration state automatically
- must not rewrite parser/extractor version surfaces automatically
- must not rewrite AI runtime contract values automatically
- must not rewrite pinned infra image tags automatically

### Failure behavior

- return non-zero on malformed version, unresolved writable surface, partial sync, or post-sync inconsistency

## Task: `task version:check`

### Purpose

Validate that all declared version surfaces are consistent with the current release manifest and release policy.

### Inputs

- none

### Required behavior

- validate root `version.json`
- verify all `sync` surfaces match `productVersion`
- inspect all `validate` surfaces and produce pass/warn/fail results
- include validation of:
  - GUI-visible version alignment
  - backend runtime version alignment
  - API namespace expectations
  - Alembic release-state visibility
  - parser/extractor traceability surfaces
  - AI runtime contract surfaces
  - pinned image version surfaces

### Failure behavior

- return non-zero on any required mismatch or malformed surface
- include actionable messages that identify the failing surface and the reason

## Task: `task release:check`

### Required integration behavior

- run version validation as part of release preflight
- keep existing backend/frontend quality checks in place
- block release readiness when version validation fails

## Output contract

Human-readable output is sufficient for MVP, but every task report must include:

- product version under evaluation
- per-surface status rows
- summary outcome
- non-zero exit on blocking failures
