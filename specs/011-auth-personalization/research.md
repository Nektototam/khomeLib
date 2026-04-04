# Research: Базовая аутентификация и персонализация

## Decision: Replace env-var HTTP Basic admin access with persisted application users and database-backed sessions

### Rationale

- The current backend admin protection is an environment-variable HTTP Basic dependency, which is enough for operator bootstrap but cannot satisfy self-registration, per-user personalization, role transfer, or forced logout for disabled accounts.
- The clarified spec requires the first registered user to become admin automatically, later users to self-register with a normal role, and active sessions to be revoked immediately when an account is disabled.
- Opaque persisted sessions fit the local-first product better than stateless tokens because they support immediate revocation, logout, account disable, and last-admin protection without adding token blacklist complexity.

### Alternatives considered

- **Keep HTTP Basic for `/admin` and add user auth only for reader flows**: rejected because operator identity, account management, and forced logout would still sit outside the product user model.
- **Use stateless JWT access tokens only**: rejected because immediate session invalidation for disabled accounts becomes more complex than the slice requires.

## Decision: Keep backend auth/session state as the source of truth and adapt Next.js fetch/proxy helpers around it

### Rationale

- The backend already owns the authoritative API contracts and authorization boundaries; duplicating auth logic in the frontend would split policy across two stacks.
- The frontend already uses server components, server actions, and a browser-only internal admin proxy, so this repository naturally supports a pattern where Next forwards authenticated requests to the backend rather than becoming the identity authority itself.
- A server-issued HttpOnly session cookie combined with authenticated fetch helpers and a same-origin proxy for browser runtime gives consistent behavior for server-rendered pages, live-refresh client components, and admin actions.

### Alternatives considered

- **Frontend-only auth state in localStorage/sessionStorage**: rejected because it is weaker for security, conflicts with HttpOnly session invalidation, and does not fit server-rendered routes well.
- **Direct browser-to-backend auth for every route without adapting Next helpers**: rejected because current client-side admin/live components already rely on same-origin proxies and would otherwise need broader cross-origin session handling.

## Decision: Persist user-scoped reader state and history in PostgreSQL, leaving browser localStorage as a non-authoritative UX cache only

### Rationale

- The current reader view stores chunk position in browser localStorage keyed only by `content_item_id`, which is explicitly incompatible with multi-user personalization because users on the same device would overwrite each other.
- The feature scope requires personal reader data to be tied to accounts and separated across users.
- A compact persisted reader-state model can cover progress, continue-reading context, and history now, while leaving richer notes/highlights/annotations for the later reader workspace slice.

### Alternatives considered

- **Keep reader progress only in localStorage**: rejected because it cannot satisfy account-bound personalization or shared-device isolation.
- **Implement full notes/highlights/bookmarks subsystem in this slice**: rejected because it would pull the auth slice into the larger reader workspace scope too early.

## Decision: Keep self-registration open after bootstrap, but assign first-admin status atomically at persistence time

### Rationale

- Clarification confirmed that self-registration remains open even after the first admin exists.
- Clarification also confirmed that only the first successfully created account becomes admin automatically, while other nearly simultaneous successful registrations become normal users.
- The safest and simplest way to honor both rules is to make first-admin assignment part of the same persisted transaction that creates the user record.

### Alternatives considered

- **Allow only the very first registration and require admins to create later users manually**: rejected because it contradicts the clarified open-registration rule.
- **Serialize all bootstrap registrations behind an explicit global lock**: rejected because a transactional first-user invariant is simpler and sufficient for the expected small-scale local deployment.

## Decision: Preserve existing public catalog discovery, but gate personal and operator surfaces behind authenticated user sessions

### Rationale

- The current product already exposes catalog, item detail, and reader discovery flows without a user model; forcing the entire catalog behind auth would expand the slice and create more UI churn than necessary.
- The clarified spec is strict about protecting personal context and admin capabilities, but it does not require every anonymous discovery route to disappear immediately.
- Keeping public discovery stable while introducing authenticated personal surfaces reduces migration risk and preserves the vertical-slice principle.

### Alternatives considered

- **Require authentication for the entire application immediately**: rejected because it is a larger product change than the clarified requirements demand and would complicate catalog smoke paths.
- **Keep personal context partially available without auth**: rejected because it breaks the privacy and per-user isolation goals of the slice.

## Decision: Use Argon2-class password hashing and rolling persisted sessions with explicit revocation

### Rationale

- Passwords must never be stored or compared in plaintext, and modern password hashing should be delegated to a battle-tested library rather than handwritten crypto.
- Rolling persisted sessions align with the local home-library experience better than ultra-short-lived tokens, while still supporting forced logout and disable flows.
- This choice keeps complexity low while satisfying the need for secure registration/login and immediate access revocation.

### Alternatives considered

- **Plain SHA-256 or custom salted hashing**: rejected because it is not suitable for password storage.
- **Very short-lived one-shot sessions only**: rejected because it would create needless friction for a small trusted local deployment.
