# khomeLib Constitution

## Core Principles

### I. Local-First and Privacy-First
`khomeLib` exists to serve a private local library. Core features MUST work in a local deployment over NAS and other attached storage roots without requiring cloud services. External services are optional accelerators, not mandatory dependencies. AI capabilities MUST prefer explainable answers with source attribution over opaque convenience.

### II. Vertical Slices over Layer-Only Work
Major work MUST be specified and delivered as user-visible or operator-visible vertical slices. A slice should connect contracts, storage, backend behavior, and UI or operational visibility where appropriate. Pure backend-first expansion is acceptable only for small internal refactors or enabling work that is clearly tied to an approved feature spec.

### III. Persisted Ingestion Truth
Catalog, ingestion, and AI features MUST build on persisted operational artifacts rather than opaque ad hoc reconstruction whenever durability matters. `storage_roots`, `content_items`, `content_files`, metadata-only `content_texts`, metadata-only `text_chunks`, `scan_jobs`, and `ingest_events` are the operational source of truth. Reader full text is an explicit exception: user-visible readable copies belong in user-scoped personal artifacts, not in PostgreSQL text blobs. User-facing and admin-facing capabilities MUST be able to explain what was discovered, extracted, skipped, materialized, or failed.

### IV. Contract-Driven, Test-Backed Delivery
Every meaningful change MUST preserve or improve explicit contracts: API payloads, persisted states, and workflow expectations. Backend changes MUST include automated verification where practical, with API and integration coverage preferred for contract-bearing behavior. Frontend and reader slices MUST include at least a smoke path that proves the primary user journey end to end.

### V. Simplicity, Observability, and Evolutionary Design
Start with the smallest implementation that satisfies the current slice, but design it so it can evolve into worker execution, richer reader preparation, OPDS, and semantic retrieval without breaking public contracts unnecessarily. New subsystems MUST earn their complexity. Operational flows SHOULD emit observable states and events before they become asynchronous or distributed.

## Technical Constraints

- Backend baseline: Python `3.13`, FastAPI, SQLAlchemy 2, Alembic, `uv`.
- Primary persistent store: PostgreSQL in development/production, SQLite allowed for tests.
- Frontend target: Next.js web application.
- Background execution target: dedicated `worker/` service with Redis-backed orchestration.
- Local AI target: Ollama or equivalent local runtime; AI features must degrade gracefully when unavailable.
- Storage model MUST support multiple `storage_roots` of different source types (`nas`, `local`, `external`, `documents`).

## Development Workflow and Quality Gates

- All major work starts from a Spec Kit feature folder under `specs/[###-feature-name]/`.
- The canonical workflow is: `/speckit.constitution` → `/speckit.specify` → optional `/speckit.clarify` → `/speckit.plan` → optional `/speckit.checklist` or `/speckit.analyze` → `/speckit.tasks` → implementation.
- Specs MUST define independently testable user stories, explicit functional requirements, edge cases, and measurable success criteria.
- Backend slices are not complete until relevant tests pass and lint is clean.
- UI-oriented slices are not complete until the main user journey can be manually exercised against the local backend.
- Changes that intentionally violate this constitution MUST be called out in the plan under Complexity Tracking with a concrete justification.

## Governance

This constitution supersedes older repository notes about ad hoc SDD structure. Repository guidance, plans, and tasks MUST align with it. Amendments require updating this file, reflecting the change in active or future specs where needed, and documenting why the previous rule is no longer sufficient.

**Version**: 1.0.0 | **Ratified**: 2026-04-01 | **Last Amended**: 2026-04-01
