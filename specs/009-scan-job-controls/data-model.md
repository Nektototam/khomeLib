# Data Model: Scan Job Lifecycle Controls

**Feature**: 009-scan-job-controls  
**Date**: 2026-04-03

---

## Overview

Spec 009 extends the persisted `scan_jobs` lifecycle so one job can be:

- cancelled,
- paused,
- resumed without creating a new history entry,
- archived from standard history.

The feature keeps `scan_jobs` as the primary operational truth and does **not** introduce data rollback for already persisted catalog artifacts.

---

## Persisted Entity Changes

### Table: `scan_jobs`

| Field | Type | Change | Purpose for 009 |
|---|---|---|---|
| `id` | `uuid` | existing | Stable identifier reused across pause/resume |
| `storage_root_id` | `uuid \| null` | existing | Summary pointer for one root or `null` for aggregated jobs |
| `job_type` | `text` | existing | Remains `scan` |
| `mode` | `text` | existing | Preserves `full` / `incremental` intent |
| `status` | `text` | expanded | Adds lifecycle states `paused` and `cancelled` alongside `queued`, `running`, `completed`, `error` |
| `started_at` | `timestamp` | existing | Tracks when active processing began |
| `finished_at` | `timestamp \| null` | existing | Set for terminal states including `cancelled` |
| `stats` | `json` | existing + richer payload | Keeps progress counters and runtime diagnostics |
| `request_payload_json` | `json` | new | Persists the original scan request needed for deterministic resume |
| `checkpoint_json` | `json \| null` | new | Persists the latest cooperative resume point |
| `control_request_json` | `json \| null` | new | Stores pending operator intent such as `pause` or `cancel` until the worker acknowledges it |
| `archived_at` | `timestamp \| null` | new | Marks a job as removed from standard history without deleting operational truth |

---

## Lifecycle States

### `status` domain

| State | Meaning | Terminal? |
|---|---|---|
| `queued` | Job is persisted and waiting in the worker lifecycle | no |
| `running` | Worker is actively processing the job | no |
| `paused` | Worker acknowledged a pause request and persisted a resume checkpoint | no |
| `cancelled` | Job was intentionally stopped and will not continue | yes |
| `completed` | Job finished naturally | yes |
| `error` | Job stopped due to an unhandled failure | yes |

### Allowed transitions

| From | To | Notes |
|---|---|---|
| `queued` | `running` | Existing worker start path |
| `queued` | `cancelled` | Immediate operator cancel before worker pickup |
| `running` | `paused` | Worker acknowledges a pause request at a cooperative checkpoint |
| `running` | `cancelled` | Worker acknowledges a cancel request at a cooperative checkpoint |
| `running` | `completed` | Existing happy path |
| `running` | `error` | Existing failure path |
| `paused` | `queued` | Resume re-queues the same job for continued processing |

Invalid transitions (for example `completed -> resume`, `paused -> delete?` no, because archive only after terminal states) should fail with a contract-level conflict response.

---

## New Persisted JSON Shapes

### `request_payload_json`

Persists the original operator request for future resume/requeue logic.

Recommended shape:

```json
{
  "storage_root_ids": ["uuid-1", "uuid-2"],
  "mode": "incremental",
  "max_files": 100,
  "max_archive_members_per_archive": 25
}
```

### `control_request_json`

Represents accepted but not yet fully acknowledged operator intent.

Recommended shape:

```json
{
  "action": "pause",
  "requested_at": "2026-04-03T10:15:00Z"
}
```

Allowed `action` values:

- `pause`
- `cancel`

### `checkpoint_json`

Stores the latest safe resume point.

Recommended shape:

```json
{
  "storage_root_index": 0,
  "last_completed_relative_path": "docs/book.fb2",
  "last_completed_archive_member_path": null,
  "processed_files": 42,
  "updated_at": "2026-04-03T10:16:00Z"
}
```

Checkpoint semantics depend on deterministic traversal order. The ingestion layer must therefore use stable ordering when it relies on persisted cursors.

---

## API View Model Changes

### `ScanJobDto` additions

| Field | Type | Required | Purpose |
|---|---|---|---|
| `status` | `queued \| running \| paused \| cancelled \| completed \| error` | yes | Expanded lifecycle visibility |
| `requested_action` | `pause \| cancel \| null` | yes | Lets the UI show accepted-but-not-yet-applied control requests |
| `requested_action_at` | `datetime \| null` | yes | Supports banners and duplicate-action prevention |

`request_payload_json`, `checkpoint_json`, and `archived_at` remain internal persistence details unless a later slice needs them in the public admin DTO.

---

## Query and Visibility Rules

### Standard admin history

- `GET /admin/scan-jobs` excludes jobs where `archived_at` is set.
- `GET /admin/scan-jobs/{id}` returns not found for archived jobs in the standard operator flow.
- `DELETE /admin/scan-jobs/{id}` sets `archived_at` and does not remove already persisted catalog data.

### Runtime control behavior

- `pause` and `cancel` may set `control_request_json` before `status` changes.
- Once the worker reaches a cooperative checkpoint, it applies the requested transition and clears `control_request_json`.
- `resume` clears pause markers, preserves the same `id`, and moves the job back into the queue lifecycle.

---

## Derived Runtime Counters

The existing `stats` payload remains the runtime summary surface. For 009 it may also carry control-related diagnostics such as:

- `resumeCount`
- `pauseCount`
- `cancelAcknowledged`
- `checkpointProcessedFiles`

These keys are diagnostics, not the source of truth for lifecycle state. Lifecycle truth lives in `status`, `control_request_json`, `checkpoint_json`, and `archived_at`.

---

## No New Top-Level Tables Required

This slice should remain implementable by extending `scan_jobs` and adjacent DTO/service logic.

It does **not** require:

- a separate `scan_job_controls` table,
- a new orchestration subsystem,
- rollback tables for ingest undo.
