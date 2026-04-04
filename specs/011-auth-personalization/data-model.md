# Data Model: Базовая аутентификация и персонализация

## Entities

### UserAccount

- `id: UUID`
- `username: string`
- `password_hash: string`
- `is_admin: boolean`
- `is_active: boolean`
- `created_at: datetime`
- `updated_at: datetime`
- `last_login_at: datetime | null`
- `disabled_at: datetime | null`

**Validation rules**:

- `username` MUST be unique.
- `password_hash` MUST store only a password-hash representation, never plaintext.
- The first successfully created `UserAccount` MUST have `is_admin = true`.
- Later self-registered users MUST default to `is_admin = false`.
- At least one active admin-capable `UserAccount` MUST remain after any admin role change or disable operation.

### UserSession

- `id: UUID`
- `user_id: UUID`
- `session_token_hash: string`
- `created_at: datetime`
- `last_seen_at: datetime`
- `expires_at: datetime`
- `revoked_at: datetime | null`
- `revoke_reason: string | null`

**Validation rules**:

- Every active session MUST belong to exactly one `UserAccount`.
- A revoked or expired session MUST no longer authorize API access.
- Disabling a user account MUST revoke all active sessions for that user immediately.
- Logout MUST revoke the current session without deleting audit-relevant timestamps.

### UserReaderState

- `id: UUID`
- `user_id: UUID`
- `content_item_id: UUID`
- `current_locator_json: object`
- `progress_percent: number`
- `first_opened_at: datetime`
- `last_opened_at: datetime`
- `open_count: integer`
- `completed_at: datetime | null`
- `view_preferences_json: object`

**Validation rules**:

- `(user_id, content_item_id)` MUST be unique.
- `progress_percent` MUST stay in the inclusive range `0..100`.
- `current_locator_json` MUST match the reader contract shape used by the current chunked reader (`chunk_offset`, `chunk_limit`, optional chunk/character locator fields).
- `last_opened_at` MUST be updated on every successful reader-state save/open event.
- `view_preferences_json` is optional and MUST only contain per-user reader presentation state, not shared catalog metadata.

### PersonalLibraryContext (derived projection)

- `user: UserAccount summary`
- `continue_reading: UserReaderState[]`
- `recently_opened: UserReaderState[]`
- `admin_capabilities: object`

**Interpretation rules**:

- This is a derived response object, not necessarily a dedicated table.
- `continue_reading` and `recently_opened` are built from persisted `UserReaderState` rows ordered by `last_opened_at` and filtered for active content items.
- `admin_capabilities` reflects the current `is_admin` state, not stale client-side assumptions.

## Relationships

- One `UserAccount` has `0..n` `UserSession` rows.
- One `UserAccount` has `0..n` `UserReaderState` rows.
- One `ContentItem` can have `0..n` `UserReaderState` rows belonging to different users.
- One `PersonalLibraryContext` is derived for exactly one authenticated `UserAccount` from that user’s persisted state.

## State Transitions

### UserAccount lifecycle

- `registered-normal` → default state for every self-registered user after bootstrap.
- `registered-admin` → only for the first successfully created account, or for users explicitly promoted later.
- `active` → can authenticate and access allowed surfaces.
- `disabled` → cannot authenticate; all active sessions are revoked immediately.

### UserSession lifecycle

- `issued` → session created after successful login or post-registration sign-in.
- `active` → valid for authenticated requests.
- `revoked` → explicit logout, account disable, or admin-triggered invalidation.
- `expired` → session lifetime elapsed; re-authentication required.

### UserReaderState lifecycle

- `created` → first authenticated open/save for a content item.
- `updated` → locator/progress/preferences changed for the same user and content item.
- `completed` → optional progress milestone where `completed_at` is set.
- `reopened` → completed item opened again; `last_opened_at` and locator update without losing history.

## Design Notes

- The model intentionally uses a simple `is_admin` boolean rather than a separate role join table because the clarified product scope has exactly two effective user states.
- Browser localStorage may still cache the latest reader page for UX smoothness, but `UserReaderState` becomes the canonical cross-device and cross-session source of truth.
- Rich notes, highlights, and bookmarks are intentionally deferred; this slice lays the identity and ownership foundation they will later depend on.
