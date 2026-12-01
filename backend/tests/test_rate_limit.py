from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot
from app.services import scan_queue


class CountingRedis:
    def __init__(self) -> None:
        self.counts: dict[str, int] = {}

    def incr(self, key: str) -> int:
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]

    def expire(self, key: str, ttl: int) -> bool:
        return True

    def ttl(self, key: str) -> int:
        return 42


def test_rate_limits_enforced_across_auth_ai_search_and_exports(
    auth_client: TestClient, db_session: Session, tmp_path, monkeypatch
) -> None:
    redis = CountingRedis()
    monkeypatch.setattr(scan_queue, "get_redis_client", lambda: redis)
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_AUTH_REQUESTS", "2")
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_AI_REQUESTS", "2")
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_SEARCH_REQUESTS", "2")
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_EXPORT_REQUESTS", "2")
    get_settings.cache_clear()

    # Auth
    for _ in range(2):
        r = auth_client.post(
            "/api/v1/auth/login",
            json={"username": "nobody", "password": "wrong-password"},
        )
        assert r.status_code == 401
    r_auth_limited = auth_client.post(
        "/api/v1/auth/login",
        json={"username": "nobody", "password": "wrong-password"},
    )
    assert r_auth_limited.status_code == 429
    assert r_auth_limited.headers.get("Retry-After") == "42"

    # AI stream
    for _ in range(2):
        r = auth_client.post("/api/v1/ai/chat/stream", json={"message": "hello"})
        assert r.status_code == 200
    assert (
        auth_client.post("/api/v1/ai/chat/stream", json={"message": "hello"}).status_code == 429
    )

    # Semantic search
    for _ in range(2):
        r = auth_client.post("/api/v1/search/semantic", json={"query": "ethics"})
        assert r.status_code == 200
    assert (
        auth_client.post("/api/v1/search/semantic", json={"query": "ethics"}).status_code == 429
    )

    # Exports
    storage_root = StorageRoot(
        name="Rate Limit Root",
        source_type="local",
        root_path=str(tmp_path),
        is_enabled=True,
    )
    item = ContentItem(title="Export Book", content_type="book")
    db_session.add_all([storage_root, item])
    db_session.flush()
    cf = ContentFile(
        content_item_id=item.id,
        storage_root_id=storage_root.id,
        relative_path="book.fb2",
        file_name="book.fb2",
        file_size_bytes=10,
        media_format="fb2",
        is_available=True,
    )
    db_session.add(cf)
    db_session.commit()

    for _ in range(2):
        r = auth_client.post(
            f"/api/v1/content-files/{cf.id}/exports",
            json={"target_format": "epub", "delivery_profile": "universal-epub"},
        )
        assert r.status_code == 200
    assert (
        auth_client.post(
            f"/api/v1/content-files/{cf.id}/exports",
            json={"target_format": "epub", "delivery_profile": "universal-epub"},
        ).status_code
        == 429
    )


def test_rate_limiter_fails_open_when_redis_unavailable(
    client: TestClient, monkeypatch
) -> None:
    def broken_redis():
        raise ConnectionError("redis unavailable")

    monkeypatch.setattr(scan_queue, "get_redis_client", broken_redis)
    monkeypatch.setenv("KHOMELIB_RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()

    r = client.post(
        "/api/v1/auth/login",
        json={"username": "nobody", "password": "wrong-password"},
    )
    assert r.status_code == 401
