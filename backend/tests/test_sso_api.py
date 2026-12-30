from __future__ import annotations

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.user_account import UserAccount
from app.services import auth as auth_service
from app.services import sso_service


def _mock_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_health_endpoints_expose_sso_fields(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    monkeypatch.setenv("KHOMELIB_PASPARTO_WEB_URL", "https://pasparto.example.com/")
    get_settings.cache_clear()

    live = client.get("/api/v1/health/live")
    assert live.status_code == 200
    assert live.json()["sso_enabled"] is True
    assert live.json()["pasparto_web_url"] == "https://pasparto.example.com"

    ready = client.get("/api/v1/health/ready")
    assert ready.json()["sso_enabled"] is True
    assert ready.json()["pasparto_web_url"] == "https://pasparto.example.com"


def test_sso_exchange_reuses_sole_active_admin(
    client,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin, _ = auth_service.register_user(db_session, "owner", "password123")
    client.cookies.clear()

    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    get_settings.cache_clear()

    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["api_key"] = request.headers.get("X-API-Key")
        captured["body"] = request.read().decode("utf-8")
        return httpx.Response(
            200,
            json={
                "app_name": "aristotle",
                "user": {
                    "id": "p-1",
                    "email": "alex@example.com",
                    "is_admin": True,
                    "display_name": "Alex",
                },
                "issued_at": "2026-12-30T18:00:00Z",
            },
        )

    orig_exchange = sso_service.exchange_code_with_pasparto

    async def patched_exchange(code: str) -> sso_service.SsoIdentity:
        async with _mock_client(handler) as mc:
            return await orig_exchange(code, client=mc)

    monkeypatch.setattr("app.api.routes.auth.exchange_code_with_pasparto", patched_exchange)

    res = client.post("/api/v1/auth/sso/exchange", json={"code": "valid-admin-sso-code-1234"})
    assert res.status_code == 200, res.text
    assert res.json()["user"]["id"] == str(admin.id)
    assert res.json()["user"]["username"] == "owner"
    assert res.json()["user"]["is_admin"] is True
    assert "khomelib_session" in client.cookies
    assert captured["url"] == "https://pasparto-api.example.com/api/v1/auth/sso/exchange"
    assert captured["api_key"] == "shared-secret-key"
    assert '"app_name":"aristotle"' in str(captured["body"]) or '"app_name": "aristotle"' in str(
        captured["body"]
    )
    assert client.get("/api/v1/auth/me").status_code == 200


def test_sso_exchange_uses_default_username_when_multiple_admins(
    client,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    auth_service.register_user(db_session, "admin1", "password123")
    admin2 = UserAccount(
        username="admin2",
        password_hash=auth_service.hash_password("password123"),
        is_admin=True,
        is_active=True,
    )
    db_session.add(admin2)
    db_session.commit()
    client.cookies.clear()

    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    monkeypatch.setenv("KHOMELIB_PASPARTO_SSO_DEFAULT_USERNAME", "admin2")
    get_settings.cache_clear()

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "app_name": "aristotle",
                "user": {
                    "id": "p-2",
                    "email": "boss@example.com",
                    "is_admin": True,
                },
                "issued_at": "2026-12-30T18:00:00Z",
            },
        )

    orig_exchange = sso_service.exchange_code_with_pasparto

    async def patched_exchange(code: str) -> sso_service.SsoIdentity:
        async with _mock_client(handler) as mc:
            return await orig_exchange(code, client=mc)

    monkeypatch.setattr("app.api.routes.auth.exchange_code_with_pasparto", patched_exchange)

    res = client.post("/api/v1/auth/sso/exchange", json={"code": "multi-admin-code-123456"})
    assert res.status_code == 200
    assert res.json()["user"]["username"] == "admin2"


def test_sso_exchange_auto_provisions_non_admin_and_blocks_password_login(
    client,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    get_settings.cache_clear()

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "app_name": "aristotle",
                "user": {
                    "id": "p-3",
                    "email": "reader@example.com",
                    "is_admin": False,
                },
                "issued_at": "2026-12-30T18:00:00Z",
            },
        )

    orig_exchange = sso_service.exchange_code_with_pasparto

    async def patched_exchange(code: str) -> sso_service.SsoIdentity:
        async with _mock_client(handler) as mc:
            return await orig_exchange(code, client=mc)

    monkeypatch.setattr("app.api.routes.auth.exchange_code_with_pasparto", patched_exchange)

    res = client.post("/api/v1/auth/sso/exchange", json={"code": "new-reader-code-123456"})
    assert res.status_code == 200
    created = db_session.scalar(
        select(UserAccount).where(UserAccount.username == "reader@example.com")
    )
    assert created is not None
    assert created.password_hash == "!"
    assert created.is_admin is False

    # Password login must fail cleanly with 401 (never 500 UnknownHashError)
    client.cookies.clear()
    pw_login = client.post(
        "/api/v1/auth/login",
        json={"username": "reader@example.com", "password": "password123"},
    )
    assert pw_login.status_code == 401


def test_sso_exchange_rejects_disabled_user(
    client,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user, _ = auth_service.register_user(db_session, "disabled@example.com", "password123")
    user.is_active = False
    db_session.commit()
    client.cookies.clear()

    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    get_settings.cache_clear()

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "app_name": "aristotle",
                "user": {
                    "id": "p-4",
                    "email": "disabled@example.com",
                    "is_admin": False,
                },
                "issued_at": "2026-12-30T18:00:00Z",
            },
        )

    orig_exchange = sso_service.exchange_code_with_pasparto

    async def patched_exchange(code: str) -> sso_service.SsoIdentity:
        async with _mock_client(handler) as mc:
            return await orig_exchange(code, client=mc)

    monkeypatch.setattr("app.api.routes.auth.exchange_code_with_pasparto", patched_exchange)

    res = client.post("/api/v1/auth/sso/exchange", json={"code": "disabled-user-code-1234"})
    assert res.status_code == 401


@pytest.mark.parametrize(
    ("upstream_status", "expected_status"),
    [
        (401, 401),
        (503, 503),
        (500, 502),
    ],
)
def test_sso_exchange_maps_upstream_errors(
    client,
    monkeypatch: pytest.MonkeyPatch,
    upstream_status: int,
    expected_status: int,
) -> None:
    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    get_settings.cache_clear()

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(upstream_status, json={"detail": "error"})

    orig_exchange = sso_service.exchange_code_with_pasparto

    async def patched_exchange(code: str) -> sso_service.SsoIdentity:
        async with _mock_client(handler) as mc:
            return await orig_exchange(code, client=mc)

    monkeypatch.setattr("app.api.routes.auth.exchange_code_with_pasparto", patched_exchange)

    res = client.post("/api/v1/auth/sso/exchange", json={"code": "error-mapping-code-1234"})
    assert res.status_code == expected_status


def test_sso_exchange_unconfigured_and_connect_error(
    client,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "")
    get_settings.cache_clear()

    unconfigured = client.post(
        "/api/v1/auth/sso/exchange",
        json={"code": "unconfigured-code-12345"},
    )
    assert unconfigured.status_code == 503

    monkeypatch.setenv("KHOMELIB_PASPARTO_BASE_URL", "https://pasparto-api.example.com")
    monkeypatch.setenv("KHOMELIB_PASPARTO_API_KEY", "shared-secret-key")
    get_settings.cache_clear()

    def fail_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    orig_exchange = sso_service.exchange_code_with_pasparto

    async def patched_exchange(code: str) -> sso_service.SsoIdentity:
        async with _mock_client(fail_handler) as mc:
            return await orig_exchange(code, client=mc)

    monkeypatch.setattr("app.api.routes.auth.exchange_code_with_pasparto", patched_exchange)

    offline = client.post("/api/v1/auth/sso/exchange", json={"code": "offline-code-12345678"})
    assert offline.status_code == 502
