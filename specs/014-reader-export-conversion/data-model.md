# Data Model: Reader Export Conversion

## Overview

Фича добавляет shared metadata/model слой для converted download artifacts поверх уже существующих `content_files`. Источником истины для оригинального файла остаётся `content_files`; модель ниже описывает только derived export layer и user-facing offer representation.

## Entities

### 1. `ContentFileExportArtifact`

**Purpose**: persisted metadata record for a converted artifact generated from one downloadable source file.

**Suggested fields**:

- `id` — UUID PK
- `content_file_id` — UUID FK -> `content_files.id`
- `source_signature` — text not null
- `source_hash_sha256` — text null
- `target_format` — text not null (`epub`, `azw3`, later `mobi`, `kepub`, etc.)
- `delivery_profile` — text not null (`universal-epub`, `kindle-send`, `kindle-usb`, etc.)
- `converter_name` — text not null (`calibre-ebook-convert`)
- `converter_version` — text null
- `storage_path` — text null
- `file_name` — text null
- `mime_type` — text null
- `file_size_bytes` — bigint not null default `0`
- `status` — text not null (`pending`, `ready`, `error`, `stale`, `unsupported`)
- `error_code` — text null
- `error_message` — text null
- `generated_at` — timestamptz null
- `last_accessed_at` — timestamptz null
- `created_at` — timestamptz not null
- `updated_at` — timestamptz not null

**Constraints / invariants**:

- unique(`content_file_id`, `source_signature`, `target_format`, `delivery_profile`)
- `storage_path`, `file_name`, `mime_type` MUST be present when `status = ready`
- `error_code` or `error_message` SHOULD be present when `status = error` or `unsupported`
- a `ready` artifact becomes `stale` when the current source file signature no longer matches `source_signature`
- artifact records are shared across users because they derive from source files, not personal reading state

**Relationships**:

- many export artifacts may belong to one `content_file`
- one artifact corresponds to exactly one `source_signature + target_format + delivery_profile`

---

### 2. `DownloadOffer`

**Purpose**: transient DTO returned to the frontend for each downloadable option.

**Suggested fields**:

- `offer_key` — stable string key (`original`, `epub`, `azw3-kindle-usb`, etc.)
- `kind` — enum (`original`, `converted`)
- `label` — user-facing short label
- `description` — compact explanatory text for UI/help
- `source_file_id` — UUID
- `target_format` — text null for original, non-null for converted
- `delivery_profile` — text null for original, non-null for converted
- `availability_status` — enum (`ready`, `can_generate`, `pending`, `unsupported`, `error`)
- `unsupported_reason` — text null
- `download_url` — text null
- `prepare_url` — text null
- `mime_type` — text null
- `file_name` — text null
- `artifact_id` — UUID null

**Rules**:

- every content file with a valid original download path yields exactly one `original` offer
- converted offers are emitted only when the source/target matrix knows about them
- `download_url` is present for `original` and for converted offers already `ready`
- `prepare_url` is present for converted offers that are `can_generate` or `error`-retryable

---

### 3. `FormatMatrixEntry`

**Purpose**: configuration-level rule that determines whether a source file can produce a target export.

**Suggested fields** (in code/config, not necessarily DB-first):

- `source_media_format`
- `target_format`
- `delivery_profile`
- `converter_name`
- `is_enabled`
- `requires_materialized_source`
- `notes`

**MVP examples**:

- `fb2 -> epub / universal-epub`
- `fb2 -> azw3 / kindle-usb`
- `txt -> epub / universal-epub`
- `epub -> azw3 / kindle-usb`

---

### 4. `ExportPreparationRequest`

**Purpose**: request payload/command for creating or reusing an export artifact.

**Suggested fields**:

- `content_file_id`
- `target_format`
- `delivery_profile`
- `requested_by_user_id` — optional for audit/logging if auth context is useful
- `force_regenerate` — optional boolean, default `false`

**Rules**:

- request is rejected as `unsupported` if no matrix entry exists
- request reuses a `ready` artifact when `source_signature` still matches
- request regenerates or reports `stale` when current source diverges from cached artifact metadata

## State Transitions

### `ContentFileExportArtifact.status`

```text
missing -> pending -> ready
missing -> pending -> error
missing -> unsupported
ready -> stale
stale -> pending -> ready
error -> pending -> ready
```

### Transition semantics

- **missing -> pending**: first eligible preparation request starts generation
- **pending -> ready**: conversion succeeds and artifact is written to runtime storage
- **pending -> error**: converter exits unsuccessfully or times out
- **missing -> unsupported**: no matrix entry or conversion tool unavailable for this target
- **ready -> stale**: source file hash/signature/path validity changed after rescanning
- **stale -> pending**: regeneration starts

## Storage Layout

Suggested runtime artifact layout:

```text
data/runtime/
└── exports/
    └── content-files/
        └── {content_file_id}/
            └── {source_signature}/
                └── {delivery_profile}/
                    └── book.{target_extension}
```

### Layout rules

- artifact directory is shared and deterministic
- `source_signature` partitions generations across file changes
- `delivery_profile` separates, for example, `universal-epub` from `kindle-usb`
- cleanup may safely remove older source-signature directories once no records point to them

## Validation Rules

- original download availability MUST be evaluated independently from conversion capability
- archive-backed files MUST resolve to a materializable local source before conversion starts
- `target_format` MUST come from an explicit allowlist
- a ready artifact MUST never be served if its file path no longer exists
- a stale artifact MUST not be surfaced as `ready` even if the old file still exists on disk

## Non-Goals in MVP Model

- no user-scoped export artifacts
- no DB blob storage for generated binaries
- no attempt to encode every future device nuance in v1; `delivery_profile` is the extensibility point
- no whole-library batch pre-generation requirement; artifacts are demand-driven first
