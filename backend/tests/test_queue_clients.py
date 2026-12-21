from types import SimpleNamespace
from uuid import uuid4

from dramatiq.brokers.stub import StubBroker
from redis.backoff import NoBackoff
from redis.retry import Retry

from app.schemas.admin import ScanQueuePayload
from app.services import scan_queue


def test_scan_queue_redis_client_uses_fail_fast_socket_timeouts(monkeypatch) -> None:
    captured: dict[str, object] = {}

    def fake_from_url(url: str, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return object()

    scan_queue.get_redis_client.cache_clear()
    monkeypatch.setattr(
        scan_queue,
        "get_settings",
        lambda: SimpleNamespace(
            redis_url="redis://example:6379/0",
            redis_socket_connect_timeout_seconds=1.5,
            redis_socket_timeout_seconds=2.5,
        ),
    )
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


def test_scan_queue_dramatiq_enqueue_list_and_ack_roundtrip(monkeypatch) -> None:
    broker = StubBroker()
    broker.declare_queue(scan_queue.get_dramatiq_queue_name())
    monkeypatch.setattr(scan_queue, "get_broker", lambda: broker)

    payload = ScanQueuePayload(
        job_id=uuid4(),
        storage_root_ids=[uuid4()],
        mode="incremental",
    )

    scan_queue.enqueue_scan_job(payload)

    queued = scan_queue.list_queued_scan_jobs()
    assert queued == [payload]

    consumed = scan_queue.consume_next_scan_message(block=False)
    assert consumed is not None
    consumer, message_proxy, decoded = consumed
    assert decoded == payload
    consumer.ack(message_proxy)
    consumer.close()

    assert scan_queue.list_queued_scan_jobs() == []
