# Quickstart: Базовая аутентификация и персонализация

## Goal

Пройти базовый manual smoke path для feature `011-auth-personalization`: bootstrap первого администратора, обычная регистрация второго пользователя, вход/выход, выдача admin-прав, отключение аккаунта и проверка user-scoped reader state.

## Prerequisites

- PostgreSQL доступен для backend runtime и Alembic.
- Backend зависимости установлены в `backend/.venv`.
- Frontend зависимости установлены в `frontend/node_modules`.
- Локальный backend API и frontend app используют согласованные URL в dev-конфигурации.

## Setup

### 1. Apply database migrations

From `backend/`:

```text
.venv/Scripts/python.exe -m alembic upgrade head
```

### 2. Start backend

From `backend/`:

```text
uv run uvicorn app.main:app --reload
```

### 3. Start frontend

From `frontend/`:

```text
npm run dev
```

## Manual smoke flow

### 1. Bootstrap first administrator

1. Open the registration page.
2. Register the first account with `логин + пароль`.
3. Verify that the account is created successfully.
4. Verify that this first account is treated as an admin immediately.

### 2. Verify normal self-registration after bootstrap

1. Open the registration page in a fresh browser session.
2. Register a second account.
3. Verify that the second account can sign in.
4. Verify that it does **not** receive admin access by default.

### 3. Verify admin user management

1. Sign in as the first admin.
2. Open the admin user-management screen.
3. Promote the second account to admin.
4. Verify the promoted account can access admin screens.
5. Verify the system refuses to remove admin rights from the last remaining admin.

### 4. Verify forced logout on disable

1. Keep the second account signed in.
2. Disable that account from an admin session.
3. Verify the active session stops working immediately.
4. Verify the disabled account cannot sign in again until re-enabled.

### 5. Verify personal reader context

1. Sign in as one user and open a readable content item.
2. Save or trigger a reader-position update.
3. Verify that the personal context shows continue-reading / recent-reading data for that user.
4. Sign in as another user and verify the previous user’s reader state is not shown.

## Validation commands

### Backend

From `backend/`:

```text
.venv/Scripts/python.exe -m pytest
```

### Frontend typecheck

From `frontend/`:

```text
npm run typecheck
```

### Frontend tests

From `frontend/`:

```text
npm run test
```

### Frontend build

From `frontend/`:

```text
npm run build
```

## Session validation notes

Validated in this implementation session:

- Backend regression suite: `119 passed, 1 skipped` via `backend/.venv/Scripts/python.exe -m pytest`
- Backend auth/personalization/admin targeted suite: `14 passed` via `backend/.venv/Scripts/python.exe -m pytest tests/test_auth_api.py tests/test_auth_guards.py tests/test_admin_users_api.py tests/test_personalization_api.py -q`
- Backend auth/logging follow-up suite: `13 passed` via `backend/.venv/Scripts/python.exe -m pytest tests/test_logging_config.py tests/test_auth_api.py tests/test_auth_guards.py -q`
- Frontend typecheck: passed via `npm run typecheck`
- Frontend tests: `40 passed` via `npm run test`
- Frontend production build: passed via `npm run build`

Additional hardening validated in this rerun:

- Expired or revoked session cookies are cleared by `/auth/me` before the frontend redirects users back to login.
- Browser-side personalization/admin flows now surface auth-required failures distinctly, which lets protected UX react immediately to revoked sessions.
- Internal auth/admin proxy routes now preserve empty upstream `204/205/304` responses correctly, which fixes logout and admin delete flows in the live Next.js runtime.
- Backend `uvicorn.access` logging now formats through the rendered access message, so unauthenticated `401` requests no longer produce `client_addr` formatter tracebacks in dev logs.

Final smoke-path deltas captured in the live dev environment:

- Local frontend dev uses `frontend/.env.local` with `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8010/api/v1`, because port `8000` was occupied by an unrelated listener during validation.
- Live browser validation covered: `/register` rendering, session-aware topbar/account menu, successful login, successful logout back to anonymous state, and protected `/admin` access for an authenticated admin account.
- Clean-database bootstrap and multi-user role/disable invariants remain covered by backend automated tests (`test_auth_api.py`, `test_admin_users_api.py`, `test_personalization_api.py`) because the active local dev database already contained a working admin account.

Observed dynamic routes after successful frontend build:

- `/login`
- `/register`
- `/me`
- `/admin/users`
- `/api/internal/auth-proxy/[...path]`

## Expected outcome

- Первый пользователь становится администратором автоматически.
- Последующие пользователи регистрируются сами и остаются обычными пользователями, пока админ не повысит им роль.
- Отключение аккаунта немедленно обрывает его доступ.
- Reader progress/history больше не смешиваются между пользователями.
