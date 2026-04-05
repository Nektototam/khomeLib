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
