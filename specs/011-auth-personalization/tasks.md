# Tasks: Базовая аутентификация и персонализация

**Input**: Design documents from `/specs/011-auth-personalization/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/auth-personalization.openapi.yaml`, `quickstart.md`

**Tests**: This feature uses test tasks because the design is explicitly contract-driven and test-backed, and each user story already defines an independent verification path.

**Organization**: Tasks are grouped by user story so each slice can be implemented, tested, and demonstrated independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on incomplete tasks)
- **[Story]**: User story label (`[US1]`, `[US2]`, `[US3]`, `[US4]`)
- Every task includes the exact file path(s) to change

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare dependency and configuration surfaces required by the auth/personalization slice.

- [x] T001 Add password-hashing and session-support dependencies in `backend/pyproject.toml`
- [x] T002 [P] Document auth/session configuration surfaces in `frontend/.env.example`, `backend/README.md`, and `frontend/README.md`

**Checkpoint**: Dependencies and configuration surfaces are ready for foundational implementation.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Build the shared identity, session, and persistence foundation that all user stories depend on.

**⚠️ CRITICAL**: No user story work should begin until this phase is complete.

- [x] T003 Create the users/sessions/reader-state migration in `backend/alembic/versions/20260404_00xx_add_users_sessions_and_reader_state.py`
- [x] T004 [P] Add `UserAccount`, `UserSession`, and `UserReaderState` SQLAlchemy models in `backend/app/models/user_account.py`, `backend/app/models/user_session.py`, `backend/app/models/user_reader_state.py`, and `backend/app/models/__init__.py`
- [x] T005 [P] Add shared auth/admin/personalization schemas in `backend/app/schemas/auth.py`, `backend/app/schemas/admin_users.py`, and `backend/app/schemas/personalization.py`
- [x] T006 [P] Implement shared password, session-token, and current-user primitives in `backend/app/services/auth.py` and `backend/app/core/auth.py`
- [x] T007 [P] Implement shared account-management and reader-personalization services in `backend/app/services/users.py` and `backend/app/services/personalization.py`
- [x] T008 Wire session settings and new route modules in `backend/app/core/config.py`, `backend/app/api/routes/auth.py`, `backend/app/api/routes/me.py`, and `backend/app/api/router.py`

**Checkpoint**: Backend identity foundation is ready; user-story work can proceed in priority order or in parallel with seeded fixtures where needed.

---

## Phase 3: User Story 1 - Первый пользователь регистрирует библиотеку под себя (Priority: P1) 🎯 MVP

**Goal**: Let the first visitor self-register with `логин + пароль`, automatically become the first admin, and land in an authenticated owner-capable shell.

**Independent Test**: On a fresh database, the first successful registration creates an authenticated account with admin rights, while a nearly simultaneous second registration becomes a normal user.

### Tests for User Story 1

- [x] T009 [P] [US1] Add backend coverage for bootstrap registration, duplicate usernames, validation errors, and first-user race handling in `backend/tests/test_auth_api.py`
- [x] T010 [P] [US1] Add frontend coverage for the bootstrap registration journey in `frontend/tests/integration/auth-flow.spec.ts`

### Implementation for User Story 1

- [x] T011 [US1] Implement transactional self-registration and first-admin assignment in `backend/app/api/routes/auth.py` and `backend/app/services/auth.py`
- [x] T012 [US1] Return authenticated registration responses and session-cookie issuance in `backend/app/schemas/auth.py` and `backend/app/core/auth.py`
- [x] T013 [P] [US1] Define frontend auth DTOs and registration validation in `frontend/lib/types/auth.ts` and `frontend/lib/schemas/auth.ts`
- [x] T014 [P] [US1] Implement the registration API client and same-origin auth proxy in `frontend/lib/api/auth.ts` and `frontend/app/api/internal/auth-proxy/[...path]/route.ts`
- [x] T015 [US1] Build the minimal registration UI in `frontend/app/register/page.tsx` and `frontend/components/auth/registration-form.tsx`
- [x] T016 [US1] Redirect a freshly registered first user into an owner-capable shell via `frontend/lib/server/session.ts` and `frontend/app/page.tsx`

**Checkpoint**: The library can bootstrap its first admin account end to end.

---

## Phase 4: User Story 2 - Вход в личный контекст чтения (Priority: P2)

**Goal**: Allow an existing user to sign in, sign out, and access protected personal/admin surfaces through revocable backend sessions.

**Independent Test**: A seeded active account can log in, reach protected personal space, log out cleanly, and lose access immediately when disabled.

### Tests for User Story 2

- [x] T017 [P] [US2] Add backend coverage for login, logout, current-user lookup, session expiry, and disabled-account rejection in `backend/tests/test_auth_api.py` and `backend/tests/test_auth_guards.py`
- [x] T018 [P] [US2] Add frontend coverage for login behavior and session helper utilities in `frontend/tests/unit/auth-api.spec.ts` and `frontend/tests/unit/session-helpers.spec.ts`

### Implementation for User Story 2

- [x] T019 [US2] Implement `/auth/login`, `/auth/logout`, and `/auth/me` with session revocation in `backend/app/api/routes/auth.py` and `backend/app/services/auth.py`
- [x] T020 [US2] Enforce current-user and admin guards on protected routes in `backend/app/core/auth.py`, `backend/app/api/routes/me.py`, and `backend/app/api/routes/admin.py`
- [x] T021 [US2] Implement server-side session resolution and authenticated fetch helpers in `frontend/lib/server/session.ts`, `frontend/lib/api/auth.ts`, and `frontend/lib/api/client.ts`
- [x] T022 [US2] Build the login screen and shared auth error states in `frontend/app/login/page.tsx` and `frontend/components/auth/login-form.tsx`
- [x] T023 [US2] Gate authenticated navigation for personal and admin surfaces in `frontend/app/me/page.tsx`, `frontend/app/admin/layout.tsx`, and `frontend/app/loading.tsx`

**Checkpoint**: Existing accounts can authenticate and protected routes consistently honor the session state.

---

## Phase 5: User Story 3 - Персональный контекст чтения без смешения данных (Priority: P3)

**Goal**: Persist per-user reader progress/history and expose a personal library context that never leaks another user’s activity.

**Independent Test**: Two seeded users can read the same content item on the same deployment and only ever see their own progress/history in `/me` and the reader.

### Tests for User Story 3

- [x] T024 [P] [US3] Add backend coverage for personal context responses and per-user reader-state isolation in `backend/tests/test_personalization_api.py`
- [x] T025 [P] [US3] Add frontend coverage for personal context rendering and reader-state synchronization in `frontend/tests/integration/personalization-flow.spec.ts`

### Implementation for User Story 3

- [x] T026 [US3] Implement `/me/context` and `/me/content-items/{contentItemId}/reader-state` handlers in `backend/app/api/routes/me.py` and `backend/app/services/personalization.py`
- [x] T027 [US3] Serialize personal context, empty states, and reader-state payloads in `backend/app/schemas/personalization.py`
- [x] T028 [P] [US3] Implement personalization API helpers and DTOs in `frontend/lib/api/personalization.ts` and `frontend/lib/types/personalization.ts`
- [x] T029 [US3] Build the personal library page and empty-state UI in `frontend/app/me/page.tsx`, `frontend/components/app/personal-context.tsx`, and `frontend/components/app/personal-context-empty-state.tsx`
- [x] T030 [US3] Sync `frontend/components/reader/reader-view.tsx` with persisted reader state while keeping local cache as a non-authoritative fallback

**Checkpoint**: Reader progress/history becomes account-bound and remains isolated across users.

---

## Phase 6: User Story 4 - Простая модель ролей и передача административных прав (Priority: P4)

**Goal**: Let admins list accounts, promote/demote admins safely, disable accounts, and force active sessions to stop working immediately.

**Independent Test**: A seeded admin can manage another user’s role and active state, but the system rejects any attempt to remove admin rights from the last remaining admin.

### Tests for User Story 4

- [x] T031 [P] [US4] Add backend coverage for user listing, role changes, last-admin protection, and forced logout on disable in `backend/tests/test_admin_users_api.py`
- [x] T032 [P] [US4] Add frontend coverage for admin user management and revoked-session UX in `frontend/tests/integration/admin-users.spec.ts`

### Implementation for User Story 4

- [x] T033 [US4] Implement `/admin/users` list/update behavior and last-admin guard rails in `backend/app/api/routes/admin.py`, `backend/app/services/users.py`, and `backend/app/schemas/admin_users.py`
- [x] T034 [US4] Revoke active sessions on disable and admin-sensitive account changes in `backend/app/services/auth.py` and `backend/app/services/users.py`
- [x] T035 [P] [US4] Extend admin fetchers and server actions for user management in `frontend/lib/api/admin.ts` and `frontend/app/admin/actions.ts`
- [x] T036 [US4] Build the user-management screen in `frontend/app/admin/users/page.tsx` and `frontend/components/admin/user-management-table.tsx`
- [x] T037 [US4] Replace Basic-auth-specific admin bridge behavior with session-aware access in `frontend/app/api/internal/admin-proxy/[...path]/route.ts`, `frontend/.env.example`, and `frontend/app/admin/page.tsx`

**Checkpoint**: Administrative rights and account state are managed inside the product user model, with safe last-admin protection.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Finish documentation, hardening, and final smoke validation across all stories.

- [x] T038 [P] Update auth/personalization documentation in `docs/api.md`, `docs/database.md`, `backend/README.md`, and `frontend/README.md`
- [x] T039 Harden security-sensitive error handling and revoked-session UX in `backend/app/core/auth.py`, `backend/app/api/routes/auth.py`, and `frontend/lib/api/client.ts`
- [x] T040 Run the full auth/personalization quickstart and capture final command or smoke-path deltas in `specs/011-auth-personalization/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1: Setup** — no dependencies; start immediately.
- **Phase 2: Foundational** — depends on Phase 1 and blocks every user story.
- **Phase 3–6: User Stories** — all depend on Phase 2.
- **Phase 7: Polish** — depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)** — starts immediately after Foundational and is the recommended MVP slice.
- **US2 (P2)** — starts after Foundational; independent testing can use a seeded active user even if US1 is not yet shipped.
- **US3 (P3)** — starts after Foundational; independent testing can use a seeded authenticated user/session fixture even if US2 is still in progress.
- **US4 (P4)** — starts after Foundational; independent testing can use a seeded admin account, but the recommended delivery order is after US2 so the session model is already visible end to end.

### Recommended Delivery Order

1. Finish Setup
2. Finish Foundational
3. Deliver **US1** as the MVP bootstrap flow
4. Deliver **US2** for stable login/logout/session guards
5. Deliver **US3** for account-bound personalization
6. Deliver **US4** for in-product admin account management
7. Finish Polish

---

## Parallel Opportunities

### Phase 1

- `T002` can run in parallel with `T001` after dependency decisions are confirmed.

### Phase 2

- `T004`, `T005`, `T006`, and `T007` can run in parallel once the migration shape in `T003` is agreed.

### User Story 1

- `T009` and `T010` can run in parallel.
- `T013` and `T014` can run in parallel.

### User Story 2

- `T017` and `T018` can run in parallel.

### User Story 3

- `T024` and `T025` can run in parallel.
- `T028` can run in parallel with backend serialization work in `T027` once the contract fields are frozen.

### User Story 4

- `T031` and `T032` can run in parallel.
- `T035` can run in parallel with backend session-revocation work in `T034` once the admin payload shape is frozen.

---

## Parallel Example: User Story 1

```text
Task: T009 Add backend coverage for bootstrap registration, duplicate usernames, validation errors, and first-user race handling in backend/tests/test_auth_api.py
Task: T010 Add frontend coverage for the bootstrap registration journey in frontend/tests/integration/auth-flow.spec.ts
Task: T013 Define frontend auth DTOs and registration validation in frontend/lib/types/auth.ts and frontend/lib/schemas/auth.ts
Task: T014 Implement the registration API client and same-origin auth proxy in frontend/lib/api/auth.ts and frontend/app/api/internal/auth-proxy/[...path]/route.ts
```

## Parallel Example: User Story 2

```text
Task: T017 Add backend coverage for login, logout, current-user lookup, session expiry, and disabled-account rejection in backend/tests/test_auth_api.py and backend/tests/test_auth_guards.py
Task: T018 Add frontend coverage for login behavior and session helper utilities in frontend/tests/unit/auth-api.spec.ts and frontend/tests/unit/session-helpers.spec.ts
```

## Parallel Example: User Story 3

```text
Task: T024 Add backend coverage for personal context responses and per-user reader-state isolation in backend/tests/test_personalization_api.py
Task: T025 Add frontend coverage for personal context rendering and reader-state synchronization in frontend/tests/integration/personalization-flow.spec.ts
Task: T028 Implement personalization API helpers and DTOs in frontend/lib/api/personalization.ts and frontend/lib/types/personalization.ts
```

## Parallel Example: User Story 4

```text
Task: T031 Add backend coverage for user listing, role changes, last-admin protection, and forced logout on disable in backend/tests/test_admin_users_api.py
Task: T032 Add frontend coverage for admin user management and revoked-session UX in frontend/tests/integration/admin-users.spec.ts
Task: T035 Extend admin fetchers and server actions for user management in frontend/lib/api/admin.ts and frontend/app/admin/actions.ts
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. Validate the bootstrap-admin path on a fresh database
5. Demo or ship the MVP bootstrap flow before expanding scope

### Incremental Delivery

1. Build the shared foundation once
2. Ship **US1** to unlock first-use ownership
3. Ship **US2** to make authentication/session behavior stable across routes
4. Ship **US3** to attach reader progress/history to accounts
5. Ship **US4** to move admin account management fully into the product
6. Finish documentation and smoke validation in Phase 7

### Parallel Team Strategy

1. Pair on Setup + Foundational until the shared backend model is stable
2. Then split by slice:
   - Developer A: US1 bootstrap registration
   - Developer B: US2 login/session guards
   - Developer C: US3 personalization persistence
   - Developer D: US4 admin account management
3. Rejoin for cross-cutting hardening and quickstart validation

---

## Notes

- `[P]` tasks are intentionally limited to separate files or payload-freeze boundaries.
- Every user-story phase includes an independent verification target.
- The recommended MVP scope is **US1 only** after Setup + Foundational.
- Public catalog/discovery behavior should remain stable unless a task explicitly changes a protected surface.
- Use seeded fixtures for parallel story work when a user journey depends on auth state that another story would normally create.
