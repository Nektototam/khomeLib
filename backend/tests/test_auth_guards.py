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


def test_admin_and_storage_roots_do_not_fail_open_with_zero_users(client) -> None:
    assert client.get("/api/v1/admin/scan-jobs").status_code == 401
    assert client.get("/api/v1/storage-roots").status_code == 401
    create_response = client.post(
        "/api/v1/storage-roots",
        json={
            "name": "Unauthorized Root",
            "source_type": "local",
            "root_path": "/etc",
        },
    )
    assert create_response.status_code == 401


def test_non_admin_user_receives_403_on_admin_and_storage_roots(auth_client) -> None:
    scan_jobs_response = auth_client.get("/api/v1/admin/scan-jobs")
    assert scan_jobs_response.status_code == 403

    storage_roots_response = auth_client.get("/api/v1/storage-roots")
    assert storage_roots_response.status_code == 403

    create_response = auth_client.post(
        "/api/v1/storage-roots",
        json={
            "name": "Member Root",
            "source_type": "local",
            "root_path": "/tmp/books",
        },
    )
    assert create_response.status_code == 403


def test_ai_semantic_downloads_and_opds_require_auth_by_default(client) -> None:
    missing_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"

    assert client.post("/api/v1/ai/chat/library", json={"message": "hello"}).status_code == 401
    assert (
        client.post(
            f"/api/v1/ai/chat/content-items/{missing_id}",
            json={"message": "hello"},
        ).status_code
        == 401
    )
    assert client.post("/api/v1/search/semantic", json={"query": "hello"}).status_code == 401
    assert client.get(f"/api/v1/content-files/{missing_id}/download").status_code == 401
    assert client.get(f"/api/v1/content-files/{missing_id}/downloads").status_code == 401
    assert (
        client.post(
            f"/api/v1/content-files/{missing_id}/exports",
            json={"target_format": "epub", "delivery_profile": "universal-epub"},
        ).status_code
        == 401
    )
    assert client.get(f"/api/v1/content-file-exports/{missing_id}/download").status_code == 401

    opds_response = client.get("/opds/v1")
    assert opds_response.status_code == 401
    assert "Basic" in opds_response.headers["www-authenticate"]


def test_opds_and_downloads_accept_user_basic_auth(
    client,
    db_session: Session,
    tmp_path,
) -> None:
    from app.models.content_file import ContentFile
    from app.models.content_item import ContentItem
    from app.models.storage_root import StorageRoot

    book_path = tmp_path / "book.fb2"
    book_path.write_text("Basic Auth Book", encoding="utf-8")
    storage_root = StorageRoot(name="Basic Root", source_type="local", root_path=str(tmp_path))
    db_session.add(storage_root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Basic Auth Book",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()
    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="book.fb2",
        file_name="book.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=True,
    )
    db_session.add(content_file)
    auth_service.register_user(db_session, "opds-reader", PASSWORD)

    headers = _basic_auth_headers("opds-reader", PASSWORD)
    opds_response = client.get("/opds/v1", headers=headers)
    assert opds_response.status_code == 200

    download_response = client.get(
        f"/api/v1/content-files/{content_file.id}/download",
        headers=headers,
    )
    assert download_response.status_code == 200
    assert download_response.content == b"Basic Auth Book"


def test_anonymous_opds_and_downloads_can_be_explicitly_enabled(
    client,
    db_session: Session,
    monkeypatch,
    tmp_path,
) -> None:
    from app.models.content_file import ContentFile
    from app.models.content_item import ContentItem
    from app.models.storage_root import StorageRoot

    book_path = tmp_path / "public.fb2"
    book_path.write_text("Public Book", encoding="utf-8")
    storage_root = StorageRoot(name="Public Root", source_type="local", root_path=str(tmp_path))
    db_session.add(storage_root)
    db_session.flush()
    item = ContentItem(
        storage_root_id=storage_root.id,
        content_type="book",
        title="Public Book",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()
    content_file = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="public.fb2",
        file_name="public.fb2",
        media_format="fb2",
        mime_type="application/x-fictionbook+xml",
        is_primary=True,
        is_available=True,
    )
    db_session.add(content_file)
    db_session.commit()

    monkeypatch.setenv("KHOMELIB_ALLOW_ANONYMOUS_OPDS", "true")
    monkeypatch.setenv("KHOMELIB_ALLOW_ANONYMOUS_DOWNLOADS", "true")
    get_settings.cache_clear()
    try:
        assert client.get("/opds/v1").status_code == 200
        download_response = client.get(f"/api/v1/content-files/{content_file.id}/download")
        assert download_response.status_code == 200
        assert download_response.content == b"Public Book"
    finally:
        get_settings.cache_clear()
