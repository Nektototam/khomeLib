import base64

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import get_db
from app.main import app
from app.services import auth as auth_service

PASSWORD = "password123"


def _build_client(db_session: Session) -> TestClient:
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def _basic_auth_headers(username: str, password: str) -> dict[str, str]:
    token = base64.b64encode(f"{username}:{password}".encode("utf-8")).decode("ascii")
    return {"Authorization": f"Basic {token}"}


def test_auth_me_requires_session(client) -> None:
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401


def test_personal_full_text_search_requires_session(client) -> None:
    response = client.post(
        "/api/v1/me/search/full-text",
        json={"query": "quiet road", "limit": 10, "offset": 0},
    )
    assert response.status_code == 401


def test_admin_requires_auth_after_first_user_exists(db_session: Session) -> None:
    auth_service.register_user(db_session, "owner", PASSWORD)

    with _build_client(db_session) as anonymous_client:
        response = anonymous_client.get("/api/v1/admin/scan-jobs")
        assert response.status_code == 401

    app.dependency_overrides.clear()


def test_admin_basic_fallback_accepts_explicit_operator_password(
    db_session: Session,
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_ADMIN_PASSWORD", "bootstrap-secret")
    get_settings.cache_clear()
    auth_service.register_user(db_session, "owner", PASSWORD)

    with _build_client(db_session) as anonymous_client:
        response = anonymous_client.get(
            "/api/v1/admin/scan-jobs",
            headers=_basic_auth_headers("admin", "bootstrap-secret"),
        )
        assert response.status_code == 200
        assert response.json()["items"] == []

    app.dependency_overrides.clear()
    get_settings.cache_clear()


def test_admin_basic_fallback_stays_disabled_without_configured_password(
    db_session: Session,
    monkeypatch,
) -> None:
    monkeypatch.setenv("KHOMELIB_ADMIN_PASSWORD", "")
    get_settings.cache_clear()
    auth_service.register_user(db_session, "owner", PASSWORD)

    with _build_client(db_session) as anonymous_client:
        response = anonymous_client.get(
            "/api/v1/admin/scan-jobs",
            headers=_basic_auth_headers("admin", "bootstrap-secret"),
        )
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Basic"

    app.dependency_overrides.clear()
    get_settings.cache_clear()


def test_disabled_user_loses_access_to_authenticated_routes(db_session: Session) -> None:
    auth_service.register_user(db_session, "owner", PASSWORD)
    member, _ = auth_service.register_user(db_session, "reader", PASSWORD)

    with _build_client(db_session) as member_client:
        login_response = member_client.post(
            "/api/v1/auth/login",
            json={"username": "reader", "password": PASSWORD},
        )
        assert login_response.status_code == 200

        member.is_active = False
        db_session.commit()

        me_response = member_client.get("/api/v1/auth/me")
        assert me_response.status_code == 401

    app.dependency_overrides.clear()
