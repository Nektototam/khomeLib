from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.services import auth as auth_service

PASSWORD = "password123"


def _build_client(db_session: Session) -> TestClient:
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_admin_can_list_and_update_users(db_session: Session) -> None:
    auth_service.register_user(db_session, "owner", PASSWORD)
    member, _ = auth_service.register_user(db_session, "reader", PASSWORD)

    with _build_client(db_session) as admin_client:
        login_response = admin_client.post(
            "/api/v1/auth/login",
            json={"username": "owner", "password": PASSWORD},
        )
        assert login_response.status_code == 200

        list_response = admin_client.get("/api/v1/admin/users")
        assert list_response.status_code == 200
        payload = list_response.json()
        assert payload["total"] == 2
        assert [item["username"] for item in payload["items"]] == ["owner", "reader"]

        promote_response = admin_client.patch(
            f"/api/v1/admin/users/{member.id}",
            json={"is_admin": True},
        )
        assert promote_response.status_code == 200
        assert promote_response.json()["is_admin"] is True

        disable_response = admin_client.patch(
            f"/api/v1/admin/users/{member.id}",
            json={"is_active": False},
        )
        assert disable_response.status_code == 200
        assert disable_response.json()["is_active"] is False

    app.dependency_overrides.clear()


def test_admin_users_list_supports_bounded_pagination(db_session: Session) -> None:
    auth_service.register_user(db_session, "owner", PASSWORD)
    auth_service.register_user(db_session, "reader-a", PASSWORD)
    auth_service.register_user(db_session, "reader-b", PASSWORD)

    with _build_client(db_session) as admin_client:
        login_response = admin_client.post(
            "/api/v1/auth/login",
            json={"username": "owner", "password": PASSWORD},
        )
        assert login_response.status_code == 200

        response = admin_client.get("/api/v1/admin/users?limit=1&offset=1")

        assert response.status_code == 200
        payload = response.json()
        assert payload["total"] == 3
        assert payload["limit"] == 1
        assert payload["offset"] == 1
        assert [item["username"] for item in payload["items"]] == ["reader-a"]

    app.dependency_overrides.clear()


def test_admin_users_list_rejects_limit_above_bound(db_session: Session) -> None:
    auth_service.register_user(db_session, "owner", PASSWORD)

    with _build_client(db_session) as admin_client:
        login_response = admin_client.post(
            "/api/v1/auth/login",
            json={"username": "owner", "password": PASSWORD},
        )
        assert login_response.status_code == 200

        response = admin_client.get("/api/v1/admin/users?limit=101")

        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"][-1] == "limit"

    app.dependency_overrides.clear()


def test_last_admin_protection_and_forced_logout(db_session: Session) -> None:
    auth_service.register_user(db_session, "owner", PASSWORD)
    auth_service.register_user(db_session, "reader", PASSWORD)

    with _build_client(db_session) as admin_client, _build_client(db_session) as member_client:
        admin_login = admin_client.post(
            "/api/v1/auth/login",
            json={"username": "owner", "password": PASSWORD},
        )
        assert admin_login.status_code == 200

        member_login = member_client.post(
            "/api/v1/auth/login",
            json={"username": "reader", "password": PASSWORD},
        )
        assert member_login.status_code == 200

        demote_owner_response = admin_client.patch(
            "/api/v1/admin/users/" + admin_client.get("/api/v1/auth/me").json()["id"],
            json={"is_admin": False},
        )
        assert demote_owner_response.status_code == 409

        list_response = admin_client.get("/api/v1/admin/users")
        owner_id = next(item["id"] for item in list_response.json()["items"] if item["username"] == "reader")
        disable_member_response = admin_client.patch(
            f"/api/v1/admin/users/{owner_id}",
            json={"is_active": False},
        )
        assert disable_member_response.status_code == 200

        member_me_response = member_client.get("/api/v1/auth/me")
        assert member_me_response.status_code == 401

    app.dependency_overrides.clear()
