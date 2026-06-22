# Quickstart: Versioning policy implementation

## Prerequisites

- Active branch: `010-versioning-policy`
- Backend tooling available through `uv`
- Frontend tooling available through Node.js 22+
- Working tree is clean enough to review version-related file changes before committing

## 1. Inspect the current release version state

From repository root (`<repo-root>`):

- run `task version:show`

Expected result:

- current `productVersion` from root `version.json`
- list of declared version surfaces
- clear split between auto-synced product-version surfaces and validation-only release surfaces
- report includes backend runtime metadata and GUI-version alignment checks as dedicated surfaces

## 2. Prepare the next product version

From repository root (`<repo-root>`):

- run `task version:set VERSION=0.2.0`

Expected result:

- root `version.json` updates to `0.2.0`
- product-version surfaces are synchronized automatically
- no API namespace, Alembic head, parser version, AI runtime contract, or pinned image version is rewritten implicitly

## 3. Validate version consistency

From repository root (`<repo-root>`):

- run `task version:check`

Expected result:

- command validates all declared version surfaces
- GUI-visible version agrees with the product version
- validation-only surfaces are reported with pass/warn/fail semantics
- command exits non-zero if a required surface is inconsistent or malformed

## 4. Run release preflight

From repository root (`<repo-root>`):

- run `task release:check`

Expected result:

- version validation runs as part of release preflight
- backend/frontend quality checks still execute
- release candidate is blocked if version validation fails even when tests/build succeed

## 5. Manual smoke checks

1. Run `task version:show` and confirm the manifest reports the expected product version
2. Run `task version:set VERSION=<next-semver>` on a disposable branch or uncommitted working tree
3. Verify synced product-version surfaces changed together
4. Open the frontend shell and confirm the GUI-visible version matches the updated product version
5. Run `task version:check` and confirm validated-only surfaces are reported without being auto-rewritten
6. Run `task release:check` and confirm version validation participates in the overall release gate
7. Optionally call `/` or `/api/v1/health/ready` and confirm the returned `version` matches the manifest

## 6. Validation targets

- Version manifest parsing and SemVer validation covered by automated tests
- Product-version sync logic covered by automated tests against representative repo fixtures
- GUI-visible version remains covered by frontend unit/integration tests
- `task version:check` fails on mismatched or malformed surfaces
- `task release:check` includes version validation before considering the release ready
- backend runtime responses expose `version` for operator-facing verification
