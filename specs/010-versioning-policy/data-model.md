# Data Model: Versioning policy implementation

## Entities

### VersionManifest

- `productVersion: string` — canonical SemVer of the current product release
- `surfaces: VersionSurfaceDescriptor[]` — declarative registry of release-relevant version surfaces

**Validation rules**:

- `productVersion` must be a valid SemVer string
- `surfaces` must contain unique `id` values
- at least one surface must be marked as a product-synced surface
- every declared surface must resolve to a concrete repository artifact or derived runtime surface

### VersionSurfaceDescriptor

- `id: string` — stable identifier for the surface (for example `backend-package-version`)
- `category: "product" | "api" | "database" | "parser" | "ai-runtime" | "infra-image"`
- `syncMode: "sync" | "validate"` — whether the task workflow rewrites or only checks the surface
- `path: string` — repository-relative file path or logical source location
- `format: "json" | "toml" | "python" | "yaml" | "text" | "derived"`
- `selector: string | null` — logical selector, key path, or explanatory locator within the target file
- `description: string` — human-readable explanation of why this surface matters
- `expectedPattern: string | null` — optional pattern or rule used for validation-only surfaces

**Validation rules**:

- `syncMode = "sync"` is allowed only for product-version surfaces
- `syncMode = "validate"` is required for API namespace, DB state, parser version, AI runtime contract, and pinned image surfaces
- `path` must resolve inside the repository for file-backed surfaces
- `selector` is optional for derived surfaces but required when a file contains multiple candidate values

### ProductVersionSurface

A specialization of `VersionSurfaceDescriptor` for surfaces that mechanically inherit the product version.

- `source: "version.json#productVersion"`
- `targetValue: string` — the exact product version that should be written or exposed
- `autoUpdate: true`

**Expected initial examples**:

- root `version.json`
- backend package/app metadata surface(s)
- frontend package metadata surface(s)
- GUI-visible version derived from frontend-synced metadata

### ValidatedVersionSurface

A specialization of `VersionSurfaceDescriptor` for surfaces that are checked but not rewritten automatically.

- `source: "version.json#surfaces[*]"`
- `observedValue: string | null`
- `validationStatus: "pass" | "warn" | "fail"`
- `autoUpdate: false`

**Expected initial examples**:

- REST and OPDS API major namespaces
- Alembic head / migration path
- parser/extractor version presence and traceability fields
- AI runtime contract inputs (provider/model/dimensions/vector backend)
- pinned infra image tags

### VersionSyncResult

- `surfaceId: string`
- `previousValue: string | null`
- `newValue: string | null`
- `status: "updated" | "unchanged" | "skipped" | "failed"`
- `message: string | null`

### VersionCheckResult

- `surfaceId: string`
- `syncMode: "sync" | "validate"`
- `expectedValue: string | null`
- `observedValue: string | null`
- `status: "pass" | "warn" | "fail"`
- `message: string`

### ReleaseVersionReport

- `productVersion: string`
- `syncResults: VersionSyncResult[]`
- `checkResults: VersionCheckResult[]`
- `summary: string`
- `hasFailures: boolean`

## Relationships

- One `VersionManifest` owns many `VersionSurfaceDescriptor` entries.
- One `VersionSurfaceDescriptor` yields zero or more `VersionCheckResult` rows during validation.
- One version update command produces one `ReleaseVersionReport` containing multiple `VersionSyncResult` and `VersionCheckResult` entries.
- `ProductVersionSurface` entries consume `VersionManifest.productVersion` directly.
- `ValidatedVersionSurface` entries are compared against repository/runtime state but are never rewritten by the sync workflow.

## State Transitions

### Version task workflow

`idle -> manifest-loaded -> syncing-product-surfaces -> validating-all-surfaces -> succeeded | failed`

- `manifest-loaded`: `version.json` parsed and descriptors validated
- `syncing-product-surfaces`: only `sync` surfaces may be rewritten
- `validating-all-surfaces`: both `sync` and `validate` surfaces are checked
- `failed`: malformed SemVer, unresolved surface, partial sync, or validation failure blocks success

### Release preflight integration

`version-check-pending -> version-check-pass | version-check-fail -> quality-gate -> release-ready | release-blocked`

- `version-check-pass` is a prerequisite for a release candidate to be considered ready
- `version-check-fail` blocks `release:check` even if backend/frontend tests are otherwise green

## Derived rules

- GUI-visible version is considered correct only when it can be traced back to the synchronized product version.
- A backend or frontend surface that duplicates the product version as a writable literal should be converted into a derived or synchronized surface, not left as an unmanaged duplicate.
- Validation-only surfaces may emit warnings or failures, but they cannot be mutated by the convenience task itself.
