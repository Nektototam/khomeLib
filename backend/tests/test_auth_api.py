from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user_session import UserSession
from app.services import auth as auth_service


PASSWORD = "password123"


def test_first_registration_bootstraps_admin_and_sets_authenticated_session(client) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["user"]["username"] == "owner"
    assert payload["user"]["is_admin"] is True
    assert payload["user"]["is_active"] is True
    assert "khomelib_session" in client.cookies

    me_response = client.get("/api/v1/auth/me")
    assert me_response.status_code == 200
    assert me_response.json()["username"] == "owner"


def test_second_registration_remains_normal_user(client) -> None:
    first_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert first_response.status_code == 201

    client.cookies.clear()

    second_response = client.post(
        "/api/v1/auth/register",
        json={"username": "reader", "password": PASSWORD},
    )
    assert second_response.status_code == 201
    assert second_response.json()["user"]["is_admin"] is False


def test_registration_rejects_duplicate_username(client) -> None:
    first_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert first_response.status_code == 201

    client.cookies.clear()
    duplicate_response = client.post(
        "/api/v1/auth/register",
        json={"username": "owner", "password": PASSWORD},
    )
    assert duplicate_response.status_code == 409
    assert duplicate_response.json()["detail"] == "Username already exists."


def test_registration_validation_errors_are_returned(client) -> None:
    invalid_response = client.post(
        "/api/v1/auth/register",
        json={"username": "", "password": "short"},
    )

    assert invalid_response.status_code == 422
    error_locations = {
        tuple(item["loc"])
        for item in invalid_response.json()["detail"]
    }
    assert ("body", "username") in error_locations
    assert ("body", "password") in error_locations


def test_bootstrap_admin_check_uses_postgres_transaction_lock(monkeypatch) -> None:
    execute_calls: list[tuple[str, dict[str, int]]] = []

    class FakeDb:
        def get_bind(self):
            return SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))

        def execute(self, statement, params):
            execute_calls.append((str(statement), params))

    monkeypatch.setattr(auth_service, "has_any_registered_users", lambda db: False)

    fake_db = FakeDb()

    assert auth_service._should_assign_bootstrap_admin(fake_db) is True
    assert len(execute_calls) == 1
    assert "pg_advisory_xact_lock" in execute_calls[0][0]
    assert execute_calls[0][1] == {"lock_id": auth_service.BOOTSTRAP_ADMIN_LOCK_ID}


def test_login_logout_and_disabled_account_rejection(client, db_session: Session) -> None:
    user, _ = auth_service.register_user(db_session, "reader", PASSWORD)
    client.cookies.clear()

    login_response = client.post(
        "/api/v1/auth/login",
        json={"username": "reader", "password": PASSWORD},
    )
    assert login_response.status_code == 200
    assert login_response.json()["user"]["username"] == "reader"

    logout_response = client.post("/api/v1/auth/logout")
    assert logout_response.status_code == 204
    assert client.cookies.get("khomelib_session") is None

    user.is_active = False
    db_session.commit()

    disabled_login_response = client.post(
        "/api/v1/auth/login",
        json={"username": "reader", "password": PASSWORD},
    )
    assert disabled_login_response.status_code == 401
    assert disabled_login_response.json()["detail"] == "Account is disabled."


def test_auth_me_rejects_expired_session(client, db_session: Session) -> None:
    user, _ = auth_service.register_user(db_session, "reader", PASSWORD)
    client.cookies.clear()

    login_response = client.post(
        "/api/v1/auth/login",
        json={"username": "reader", "password": PASSWORD},
    )
    assert login_response.status_code == 200

    session_token = client.cookies.get("khomelib_session")
    assert session_token is not None

    active_session = db_session.execute(
        select(UserSession).where(
            UserSession.user_id == user.id,
            UserSession.session_token_hash == auth_service.hash_session_token(session_token),
        )
    ).scalars().first()
    assert active_session is not None
    active_session.expires_at = datetime.now(UTC) - timedelta(minutes=5)
    db_session.commit()

    me_response = client.get("/api/v1/auth/me")
    assert me_response.status_code == 401
    assert "khomelib_session=" in me_response.headers.get("set-cookie", "")
