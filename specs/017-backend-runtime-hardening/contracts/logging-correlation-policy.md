# Contract: Logging Correlation and Privacy Policy

## Purpose

Define the minimum acceptable correlation-aware logging behavior for spec `017-backend-runtime-hardening`.

## Required Correlation Signals

### HTTP request flow

Representative request logs should carry:

- `request_id`
- request path / method
- status or outcome metadata where practical

### Worker / job flow

Representative worker logs should carry:

- `job_id`
- relevant operational identifiers such as `storage_root_id` where practical
- optional linkage to `request_id` when such context is safely available

## Privacy Rules

The new logging layer MUST NOT serialize as part of correlation logging:

- request bodies by default
- content excerpts or full text
- sensitive credentials, tokens, or secrets
- raw private-library payloads not needed for diagnostics

## Allowed Runtime Metadata

Examples of acceptable metadata:

- environment name
- endpoint path
- durations
- queue name
- job identifiers
- content item / storage root IDs when operationally relevant

## Non-Goals

- no mandatory adoption of distributed tracing or external telemetry services;
- no exhaustive structured logging rewrite for every legacy log call in one slice.
