from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot


def test_create_and_list_storage_root(admin_client) -> None:
    create_response = admin_client.post(
        "/api/v1/storage-roots",
        json={
            "name": "Main NAS Library",
            "source_type": "nas",
            "root_path": r"\\nas\books",
            "scan_mode": "scheduled",
            "trust_level": "high",
            "priority": 100,
        },
    )
    assert create_response.status_code == 201
    created = create_response.json()
    assert created["name"] == "Main NAS Library"
    assert created["root_path"] == r"\\nas\books"

    list_response = admin_client.get("/api/v1/storage-roots")
    assert list_response.status_code == 200
    payload = list_response.json()
    assert payload["total"] == 1
    assert payload["items"][0]["id"] == created["id"]


def test_create_storage_root_normalizes_json_escaped_unc(admin_client) -> None:
    create_response = admin_client.post(
        "/api/v1/storage-roots",
        json={
            "name": "Escaped NAS",
            "source_type": "nas",
            "root_path": r"\\\\nas\\books",
            "scan_mode": "manual",
            "trust_level": "normal",
            "priority": 100,
        },
    )
    assert create_response.status_code == 201
    assert create_response.json()["root_path"] == r"\\nas\books"


def test_list_storage_roots_rejects_limit_above_bound(admin_client) -> None:
    response = admin_client.get("/api/v1/storage-roots?limit=101")

    assert response.status_code == 422
    payload = response.json()
    assert payload["detail"][0]["loc"][-1] == "limit"


def test_update_storage_root(admin_client) -> None:
    create_response = admin_client.post(
        "/api/v1/storage-roots",
        json={
            "name": "Docs",
            "source_type": "documents",
            "root_path": r"D:\Docs",
            "scan_mode": "manual",
            "trust_level": "normal",
            "priority": 200,
        },
    )
    storage_root_id = create_response.json()["id"]

    update_response = admin_client.patch(
        f"/api/v1/storage-roots/{storage_root_id}",
        json={
            "name": "Research Docs",
            "root_path": "/srv/docs/research",
            "is_enabled": False,
        },
    )
    assert update_response.status_code == 200
    updated = update_response.json()
    assert updated["name"] == "Research Docs"
    assert updated["root_path"] == "/srv/docs/research"
    assert updated["is_enabled"] is False


def test_storage_root_stats_from_real_db(admin_client, db_session: Session) -> None:
    storage_root = StorageRoot(
        name="Main NAS Library",
        source_type="nas",
        root_path=r"\\nas\books",
        scan_mode="scheduled",
        trust_level="high",
        priority=100,
    )
    db_session.add(storage_root)
    db_session.flush()
    db_session.add_all(
        [
            ContentItem(storage_root_id=storage_root.id, content_type="book", title="Book A"),
            ContentItem(storage_root_id=storage_root.id, content_type="document", title="Doc A"),
        ]
    )
    db_session.commit()

    response = admin_client.get(f"/api/v1/storage-roots/{storage_root.id}/stats")
    assert response.status_code == 200
    payload = response.json()
    assert payload["books_count"] == 1
    assert payload["documents_count"] == 1


def test_duplicate_storage_root_path_returns_conflict(admin_client) -> None:
    payload = {
        "name": "Main NAS Library",
        "source_type": "nas",
        "root_path": r"\\nas\books",
        "scan_mode": "scheduled",
        "trust_level": "high",
        "priority": 100,
    }
    assert admin_client.post("/api/v1/storage-roots", json=payload).status_code == 201
    duplicate_response = admin_client.post("/api/v1/storage-roots", json=payload)
    assert duplicate_response.status_code == 409
    assert duplicate_response.json() == {
        "error": {
            "code": "storage_root_conflict",
            "message": "Storage root with this path already exists.",
            "details": {"root_path": r"\\nas\books"},
        }
    }


def test_missing_storage_root_returns_structured_404(admin_client) -> None:
    missing_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"

    response = admin_client.get(f"/api/v1/storage-roots/{missing_id}")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "storage_root_not_found",
            "message": "Storage root not found.",
            "details": {"storage_root_id": missing_id},
        }
    }
