# Contract: Admin HTTP Basic Auth

**Feature**: 007-quality-improvements
**Endpoint prefix**: `POST|GET /api/v1/admin/*`

---

## Overview

Все admin-эндпоинты (`/api/v1/admin/*`) защищены опциональной HTTP Basic Auth.
Auth **включена** если `KHOMELIB_ADMIN_PASSWORD` задана (непустая строка).
Auth **отключена** по умолчанию (`KHOMELIB_ADMIN_PASSWORD=""`) — обратная совместимость.

---

## Authentication Header

```
Authorization: Basic <base64(username:password)>
```

Default username: `admin` (конфигурируется через `KHOMELIB_ADMIN_USERNAME`).

---

## Responses

### 401 Unauthorized (auth включена, credentials отсутствуют)

```
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="admin"
Content-Type: application/json

{
  "detail": "Admin authentication required."
}
```

### 401 Unauthorized (auth включена, неверные credentials)

```
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="admin"
Content-Type: application/json

{
  "detail": "Invalid admin credentials."
}
```

### 2xx (auth отключена или верные credentials)

Эндпоинт отвечает штатно.

---

## Security Properties

| Property | Value |
|---|---|
| Credential comparison | `secrets.compare_digest()` — constant-time, timing-safe |
| Password storage | Env var `KHOMELIB_ADMIN_PASSWORD`; never logged |
| Transport | HTTPS in production (HTTP acceptable for LAN-only local deploy) |
| Auth scheme | `HTTPBasic` (RFC 7617) |

---

## Configuration

| Env Var | Default | Description |
|---|---|---|
| `KHOMELIB_ADMIN_USERNAME` | `"admin"` | Admin username |
| `KHOMELIB_ADMIN_PASSWORD` | `""` | Admin password. **Empty string disables auth.** |

---

## Implementation Reference

- `backend/app/core/auth.py` — `verify_admin_credentials` dependency
- `backend/app/api/routes/admin.py` — `router = APIRouter(dependencies=[Depends(verify_admin_credentials)])`
