from types import SimpleNamespace

from app.services import embedding_queue, scan_queue


def test_scan_queue_redis_client_uses_fail_fast_socket_timeouts(monkeypatch) -> None:
    captured: dict[str, object] = {}

    def fake_from_url(url: str, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return object()

    scan_queue.get_redis_client.cache_clear()
    monkeypatch.setattr(scan_queue, "get_settings", lambda: SimpleNamespace(
        redis_url="redis://example:6379/0",
        redis_socket_connect_timeout_seconds=1.5,
        redis_socket_timeout_seconds=2.5,
    ))
    monkeypatch.setattr(scan_queue.Redis, "from_url", fake_from_url)

    try:
        scan_queue.get_redis_client()
    finally:
        scan_queue.get_redis_client.cache_clear()

    assert captured["url"] == "redis://example:6379/0"
    assert captured["kwargs"] == {
        "decode_responses": True,
        "socket_connect_timeout": 1.5,
        "socket_timeout": 2.5,
        "retry_on_timeout": False,
    }


def test_embedding_queue_redis_client_uses_fail_fast_socket_timeouts(monkeypatch) -> None:
    captured: dict[str, object] = {}

    def fake_from_url(url: str, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return object()

    embedding_queue.get_redis_client.cache_clear()
    monkeypatch.setattr(embedding_queue, "get_settings", lambda: SimpleNamespace(
        redis_url="redis://example:6379/1",
        redis_socket_connect_timeout_seconds=0.75,
        redis_socket_timeout_seconds=1.25,
    ))
    monkeypatch.setattr(embedding_queue.Redis, "from_url", fake_from_url)

    try:
        embedding_queue.get_redis_client()
    finally:
        embedding_queue.get_redis_client.cache_clear()

    assert captured["url"] == "redis://example:6379/1"
    assert captured["kwargs"] == {
        "decode_responses": True,
        "socket_connect_timeout": 0.75,
        "socket_timeout": 1.25,
        "retry_on_timeout": False,
    }


def test_scan_queue_blocking_pop_uses_extended_socket_timeout(monkeypatch) -> None:
    captured: dict[str, object] = {}

    class FakeRedisClient:
        def blpop(self, queue_name: str, timeout: int):
            captured["queue_name"] = queue_name
            captured["timeout"] = timeout
            return None

        def close(self) -> None:
            captured["closed"] = True

    def fake_create_redis_client(*, socket_timeout=None):
        captured["socket_timeout"] = socket_timeout
        return FakeRedisClient()

    monkeypatch.setattr(scan_queue, "get_settings", lambda: SimpleNamespace(
        scan_queue_name="khomelib:scan-jobs",
        worker_poll_timeout_seconds=5,
        redis_socket_timeout_seconds=1.0,
    ))
    monkeypatch.setattr(scan_queue, "create_redis_client", fake_create_redis_client)

    result = scan_queue.dequeue_scan_job(block=True, timeout=5)

    assert result is None
    assert captured == {
        "socket_timeout": 6.0,
        "queue_name": "khomelib:scan-jobs",
        "timeout": 5,
        "closed": True,
    }


def test_embedding_queue_blocking_pop_uses_extended_socket_timeout(monkeypatch) -> None:
    captured: dict[str, object] = {}

    class FakeRedisClient:
        def blpop(self, queue_name: str, timeout: int):
            captured["queue_name"] = queue_name
            captured["timeout"] = timeout
            return None

        def close(self) -> None:
            captured["closed"] = True

    def fake_create_redis_client(*, socket_timeout=None):
        captured["socket_timeout"] = socket_timeout
        return FakeRedisClient()

    monkeypatch.setattr(embedding_queue, "get_settings", lambda: SimpleNamespace(
        embedding_queue_name="khomelib:embedding-jobs",
        worker_poll_timeout_seconds=5,
        redis_socket_timeout_seconds=1.0,
    ))
    monkeypatch.setattr(embedding_queue, "create_redis_client", fake_create_redis_client)

    result = embedding_queue.dequeue_embedding_job(block=True, timeout=5)

    assert result is None
    assert captured == {
        "socket_timeout": 6.0,
        "queue_name": "khomelib:embedding-jobs",
        "timeout": 5,
        "closed": True,
    }