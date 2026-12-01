from types import SimpleNamespace

from redis.backoff import NoBackoff
from redis.retry import Retry

from app.services import scan_queue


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
        "retry": Retry(NoBackoff(), 0),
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