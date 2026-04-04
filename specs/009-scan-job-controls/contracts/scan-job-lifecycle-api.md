# Contract: Scan Job Lifecycle API

**Feature**: 009-scan-job-controls  
**Endpoints**: `POST /api/v1/admin/scan-jobs/{job_id}/cancel`, `POST /api/v1/admin/scan-jobs/{job_id}/pause`, `POST /api/v1/admin/scan-jobs/{job_id}/resume`, `DELETE /api/v1/admin/scan-jobs/{job_id}`

---

## Shared DTO change: `ScanJobDto`

The admin scan job DTO gains lifecycle visibility for pending operator requests.

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "running",
  "requested_action": "pause",
  "requested_action_at": "2026-04-03T10:15:00Z",
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": null,
  "stats": {
    "requestedStorageRoots": 1,
    "filesDiscovered": 42,
    "contentItemsCreated": 40
  }
}
```

### Field behavior

| Field | Type | Notes |
|---|---|---|
| `status` | `queued \| running \| paused \| cancelled \| completed \| error` | Expanded lifecycle surface |
| `requested_action` | `pause \| cancel \| null` | Non-null while an accepted control request is still waiting for worker acknowledgement |
| `requested_action_at` | `datetime \| null` | Timestamp for the active pending control request |

---

## Pause a running job

### Request

```http
POST /api/v1/admin/scan-jobs/3fa85f64-5717-4562-b3fc-2c963f66afa6/pause
```

Request body: none.

### Response: pause accepted, worker still winding down

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "running",
  "requested_action": "pause",
  "requested_action_at": "2026-04-03T10:15:00Z",
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": null,
  "stats": {
    "filesDiscovered": 42
  }
}
```

### Response: paused job after worker acknowledgement

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "paused",
  "requested_action": null,
  "requested_action_at": null,
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": null,
  "stats": {
    "filesDiscovered": 45,
    "pauseCount": 1
  }
}
```

### Conflict cases

- `409 Conflict` when the job is not currently pausable (`queued`, `paused`, `cancelled`, `completed`, `error`)
- `404 Not Found` when the job does not exist or is already archived

---

## Cancel a queued or running job

### Request

```http
POST /api/v1/admin/scan-jobs/3fa85f64-5717-4562-b3fc-2c963f66afa6/cancel
```

Request body: none.

### Response: queued job cancelled immediately

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "cancelled",
  "requested_action": null,
  "requested_action_at": null,
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": "2026-04-03T10:12:00Z",
  "stats": {
    "requestedStorageRoots": 1
  }
}
```

### Response: running job accepted for cancellation

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "running",
  "requested_action": "cancel",
  "requested_action_at": "2026-04-03T10:15:00Z",
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": null,
  "stats": {
    "filesDiscovered": 42
  }
}
```

### Worker-acknowledged terminal state

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "cancelled",
  "requested_action": null,
  "requested_action_at": null,
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": "2026-04-03T10:16:00Z",
  "stats": {
    "filesDiscovered": 45,
    "cancelAcknowledged": 1
  }
}
```

### Conflict cases

- `409 Conflict` when the job is already terminal or archived
- `404 Not Found` when the job does not exist

---

## Resume a paused job

### Request

```http
POST /api/v1/admin/scan-jobs/3fa85f64-5717-4562-b3fc-2c963f66afa6/resume
```

Request body: none.

### Response

Resume reuses the same job and moves it back into the queue lifecycle.

```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "storage_root_id": "6f4f6f97-6c20-4d40-9cf5-3ee2a12d8a4b",
  "job_type": "scan",
  "mode": "incremental",
  "status": "queued",
  "requested_action": null,
  "requested_action_at": null,
  "started_at": "2026-04-03T10:10:00Z",
  "finished_at": null,
  "stats": {
    "filesDiscovered": 45,
    "resumeCount": 1
  }
}
```

### Conflict cases

- `409 Conflict` when the job is not in `paused`
- `404 Not Found` when the job does not exist or is archived

---

## Delete a terminal job from standard history

### Request

```http
DELETE /api/v1/admin/scan-jobs/3fa85f64-5717-4562-b3fc-2c963f66afa6
```

Request body: none.

### Success response

- HTTP `204 No Content`

### Behavior notes

- Delete archives the job from standard history.
- Delete does **not** remove `content_items`, `content_files`, `content_texts`, `text_chunks`, or `ingest_events` produced before deletion.
- After successful delete:
  - `GET /api/v1/admin/scan-jobs` no longer returns the job
  - `GET /api/v1/admin/scan-jobs/{job_id}` returns `404 Not Found` in the standard admin flow

### Conflict cases

- `409 Conflict` when the job is still `queued`, `running`, or `paused`
- `404 Not Found` when the job does not exist or is already archived

---

## List and detail compatibility guarantees

- Existing endpoints remain:
  - `GET /api/v1/admin/scan-jobs`
  - `GET /api/v1/admin/scan-jobs/{job_id}`
- Existing `POST /api/v1/admin/scan` contract remains unchanged.
- Standard list/detail responses are extended but remain backward-compatible:
  - old clients can continue reading the existing core fields,
  - new clients can use `requested_action` and expanded `status` values.
- Archived jobs are hidden from default operator views rather than exposed as a new public history mode in this slice.
