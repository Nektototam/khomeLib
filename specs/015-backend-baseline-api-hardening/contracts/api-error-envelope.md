# Contract: API Error Envelope (Representative Scope)

## Purpose

Define the normalized error response shape for the initial representative endpoint scope covered by spec `015-backend-baseline-api-hardening`.

## Response Shape

```json
{
  "error": {
    "code": "scan_job_not_found",
    "message": "Scan job not found.",
    "details": {}
  }
}
```

## Required Fields

- `error.code` — stable machine-readable code for the selected error path
- `error.message` — human-readable message
- `error.details` — object, may be empty

## Initial Representative Mappings

| Scenario | HTTP Status | Suggested Code |
|----------|-------------|----------------|
| missing scan job | `404` | `scan_job_not_found` |
| storage root conflict | `409` | `storage_root_conflict` |
| queue unavailable | `503` | `scan_queue_unavailable` |
| authentication required | `401` | `authentication_required` |

## Compatibility Rules

- this slice preserves existing HTTP status codes;
- the main change is response normalization, not business-semantics rewrite;
- endpoints outside the initial representative scope may remain unchanged until explicitly migrated.
