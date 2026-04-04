# Implementation Plan: Базовая аутентификация и персонализация

**Branch**: `[011-auth-personalization]` | **Date**: 2026-04-04 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/011-auth-personalization/spec.md`

## Summary

Заменить временную env-based HTTP Basic защиту админских маршрутов на полноценную продуктовую модель пользователей: минималистичная self-registration (`логин + пароль`), атомарный bootstrap первого администратора, открытая регистрация для последующих пользователей, persisted database-backed sessions с немедленной инвалидизацией при отключении аккаунта, admin user management и user-scoped reader personalization. При этом публичный каталог остаётся стабильным, а персональные и операторские поверхности начинают опираться на единый backend auth/session source of truth.

## Technical Context

**Language/Version**: Python 3.13, TypeScript 5.8, Node.js 22 LTS  
**Primary Dependencies**: FastAPI, SQLAlchemy 2, Alembic, Pydantic Settings, psycopg3, Redis worker stack, Next.js 16 App Router, React 19, react-hook-form, Zod, Vitest, pytest, Argon2-capable password hashing library (`pwdlib[argon2]` or equivalent)  
**Storage**: PostgreSQL as primary persisted store for users/sessions/personalization; SQLite for backend tests; browser localStorage remains only a non-authoritative reader UX cache  
**Testing**: pytest backend API/integration tests, Vitest unit/integration tests for frontend auth/admin/personal flows, manual browser smoke over local backend/frontend  
**Target Platform**: Local Windows development, Linux/container runtime, desktop browser usage over local NAS-backed deployment  
**Project Type**: Full-stack web application (FastAPI backend + Next.js frontend + admin/operator UI)  
**Performance Goals**: Register/login/current-user checks should feel instantaneous in local deployment (target ≤ 200 ms p95 per auth request); personal context and admin user list should return within ≤ 300 ms p95 for a small trusted user group  
**Constraints**: Local-first and privacy-first; first successful registration becomes admin; self-registration remains open after bootstrap; last-admin removal is forbidden; disabling an account must revoke active sessions immediately; existing public catalog URLs should remain stable; current reader localStorage state must stop being the canonical user-progress store  
**Scale/Scope**: Small trusted multi-user home library (dozens of accounts, low concurrent session count, tens of thousands of catalog items, reader personalization per user/content pair)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|---|---|---|
| I. Local-First and Privacy-First | ✅ PASS | Auth, registration, roles, and personalization remain fully local and database-backed; no cloud identity provider is introduced. |
| II. Vertical Slices over Layer-Only Work | ✅ PASS | The slice spans backend auth/session contracts, persisted user state, frontend login/register/personal surfaces, and admin operator behavior. |
| III. Persisted Ingestion Truth | ✅ PASS | Reader personalization is attached to persisted `content_items` and future reader artifacts instead of ephemeral browser-only state. |
| IV. Contract-Driven, Test-Backed Delivery | ✅ PASS | Plan defines explicit auth/session/admin/personalization contracts plus backend/frontend verification paths. |
| V. Simplicity, Observability, and Evolutionary Design | ✅ PASS | Design uses the smallest durable user/session model that supports future reader workspace and AI personalization without prematurely building a full social/identity subsystem. |

**Post-design re-check**: No constitution violations identified. The design keeps auth/product identity local, vertical, and contract-driven while deferring richer annotations and recommendation logic to later slices.

## Project Structure

### Documentation (this feature)

```text
specs/011-auth-personalization/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── auth-personalization.openapi.yaml
└── tasks.md
```

### Source Code (repository root)

```text
backend/
├── alembic/versions/
│   └── 20260404_00xx_add_users_sessions_and_reader_state.py
├── app/
│   ├── api/
│   │   ├── router.py
│   │   └── routes/
│   │       ├── admin.py
│   │       ├── auth.py
│   │       └── me.py
│   ├── core/
│   │   ├── auth.py
│   │   └── config.py
│   ├── models/
│   │   ├── __init__.py
│   │   ├── user_account.py
│   │   ├── user_session.py
│   │   └── user_reader_state.py
│   ├── schemas/
│   │   ├── admin_users.py
│   │   ├── auth.py
│   │   └── personalization.py
│   └── services/
│       ├── auth.py
│       ├── personalization.py
│       └── users.py
└── tests/
    ├── test_auth_api.py
    ├── test_admin_users_api.py
    ├── test_personalization_api.py
    └── test_auth_guards.py

frontend/
├── app/
│   ├── login/page.tsx
│   ├── register/page.tsx
│   ├── me/page.tsx
│   ├── admin/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── users/page.tsx
│   └── api/internal/
│       └── auth-proxy/[...path]/route.ts
├── components/
│   ├── admin/
│   ├── app/
│   ├── auth/
│   └── reader/
├── lib/
│   ├── api/
│   │   ├── admin.ts
│   │   ├── auth.ts
│   │   └── personalization.ts
│   ├── schemas/
│   │   └── auth.ts
│   ├── server/
│   │   └── session.ts
│   └── types/
│       ├── auth.ts
│       └── personalization.ts
└── tests/
    ├── integration/
    │   ├── auth-flow.spec.ts
    │   └── admin-users.spec.ts
    └── unit/
        ├── auth-api.spec.ts
        └── session-helpers.spec.ts
```

**Structure Decision**: Выбран full-stack web-application slice. Backend становится source of truth для пользователей, сессий, ролей и персонального reader state; frontend получает login/register/personal/admin UX и обновлённые fetch/proxy helpers для authenticated flows. Это соответствует конституции: один вертикальный slice вместо backend-only auth механики или frontend-only session состояния.

## Phase 0 Research Output

- Временная env-based HTTP Basic защита admin-маршрутов уже существует, но не подходит для self-registration, передачи admin-прав, forced logout и user-scoped personalization.
- Наиболее простой способ поддержать disable/logout/last-admin guarantees — persisted opaque sessions с немедленной revocation, а не stateless token-only схема.
- Текущий reader уже хранит позицию в browser localStorage по `content_item_id`; для multi-user режима это должно стать лишь UX cache, а каноническое состояние должно уйти в backend persistence.
- Для browser-runtime клиентских admin/live компонентов уже используется internal proxy pattern; его логично расширить или обобщить под session-aware authenticated requests вместо внедрения второй identity-логики во frontend.
- Публичные catalog/detail flows можно сохранить без жёсткого auth-gating, а personal/admin routes и user-bound mutations — перевести на authenticated session model без лишнего продуктового перелома.

## Phase 1 Design Output

- `research.md` фиксирует ключевые технические решения по user/session model, session transport, persisted reader personalization и bootstrap race handling.
- `data-model.md` описывает `UserAccount`, `UserSession`, `UserReaderState` и derived `PersonalLibraryContext`, включая инварианты last-admin и forced session revocation.
- `contracts/auth-personalization.openapi.yaml` задаёт planned REST contract для register/login/logout/me, personal context, user reader state и admin user management.
- `quickstart.md` описывает локальный manual smoke path и верификационные команды для backend/frontend.

## Implementation Notes

1. **Backend identity foundation first**: добавить Alembic migration и SQLAlchemy models для пользователей, сессий и user-scoped reader state.
2. **Auth/session API second**: реализовать `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me`, а также dependencies для current user / admin user и forced revocation semantics.
3. **Admin user management third**: расширить операторский контур списком пользователей и действиями enable/disable/promote/demote с guard на последнего администратора.
4. **Personalization persistence fourth**: ввести `/me/context` и `/me/content-items/{id}/reader-state`, а текущий reader localStorage перевести в режим client-side cache поверх persisted user state.
5. **Frontend auth UX and guards fifth**: добавить login/register/personal pages, session-aware fetch helpers, same-origin proxy for browser runtime, и route-level guards для `/admin` и personal surfaces.
6. **Compatibility cleanup last**: убрать зависимость frontend admin flows от env-based Basic Auth headers и сохранить public catalog behavior без ненужного auth-overreach.

## Risks and Mitigations

- **Risk**: migration from env-based Basic Auth may temporarily break current admin flows.  
  **Mitigation**: switch admin frontend and backend auth together within the same slice, keep route shapes stable, and cover the operator smoke path end to end.
- **Risk**: server-rendered and browser-rendered frontend requests may diverge in session handling.  
  **Mitigation**: centralize authenticated request forwarding in shared session helpers/proxy routes rather than letting each component invent its own transport.
- **Risk**: personalization scope may expand into full notes/highlights/bookmarks before auth foundation stabilizes.  
  **Mitigation**: limit this slice to identity, sessioning, progress/history, and personal context seed data; defer richer reader artifacts to later specs.
- **Risk**: open self-registration plus bootstrap admin logic could create inconsistent first-user outcomes under race conditions.  
  **Mitigation**: enforce first-admin assignment transactionally and test near-simultaneous registration scenarios explicitly.
- **Risk**: disabling an account while a session is active may leave stale cached UI visible.  
  **Mitigation**: require every authenticated request to honor session revocation immediately and ensure frontend reacts by redirecting to login on 401/403 from revoked sessions.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | — | — |
