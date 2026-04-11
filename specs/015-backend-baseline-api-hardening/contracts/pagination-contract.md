# Contract: Representative Pagination Parameters

## Purpose

Define the shared pagination contract for the initial representative backend list endpoints in spec `015-backend-baseline-api-hardening`.

## Parameters

- `limit` — integer, default `20`, minimum `1`, maximum `100`
- `offset` — integer, default `0`, minimum `0`

## Initial Scope

- `GET /api/v1/admin/scan-jobs`
- `GET /api/v1/admin/ingest-events`
- `GET /api/v1/content-items`
- `GET /api/v1/storage-roots`

## Response Echo

Representative paginated responses continue to include:

- `items`
- `total`
- `limit`
- `offset`

## Validation Behavior

- oversized `limit` requests are rejected by request validation;
- negative `offset` values are rejected by request validation;
- the shared contract should be reusable across multiple route modules rather than duplicated per endpoint.

## Notes

- `GET /api/v1/admin/users` may keep a higher default if needed, but should still respect an agreed upper bound.
- This contract is intentionally narrow to make rollout safe before expanding across the entire API surface.
