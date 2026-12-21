from __future__ import annotations

import logging
import re
from functools import lru_cache
from typing import Any
from uuid import UUID

import dramatiq
from dramatiq.brokers.redis import RedisBroker
from dramatiq.brokers.stub import StubBroker
from dramatiq.errors import DramatiqError
from redis import Redis
from redis.backoff import NoBackoff
from redis.exceptions import RedisError
from redis.retry import Retry

from app.core.config import get_settings
from app.schemas.admin import ScanQueuePayload

logger = logging.getLogger(__name__)

DRAMATIQ_NAMESPACE = "khomelib:dramatiq"
SCAN_ACTOR_NAME = "execute_scan_job"
_INVALID_QUEUE_CHAR_RE = re.compile(r"[^a-zA-Z0-9._-]+")


class ScanQueueUnavailableError(Exception):
    """Raised when the scan queue cannot be reached."""


def get_dramatiq_queue_name() -> str:
    """Normalize the configured queue name for Dramatiq (which forbids colons)."""
    raw = (get_settings().scan_queue_name or "scan_jobs").strip()
    normalized = _INVALID_QUEUE_CHAR_RE.sub("_", raw).strip("._-")
    if not normalized or not (normalized[0].isalpha() or normalized[0] == "_"):
        normalized = f"q_{normalized}" if normalized else "scan_jobs"
    return normalized


def create_redis_client(
    *,
    socket_timeout: float | None = None,
    decode_responses: bool = True,
) -> Redis:
    settings = get_settings()
    effective_socket_timeout = (
        settings.redis_socket_timeout_seconds
        if socket_timeout is None
        else max(settings.redis_socket_timeout_seconds, socket_timeout)
    )
    return Redis.from_url(
        settings.redis_url,
        decode_responses=decode_responses,
        socket_connect_timeout=settings.redis_socket_connect_timeout_seconds,
        socket_timeout=effective_socket_timeout,
        retry=Retry(NoBackoff(), 0),
    )


@lru_cache(maxsize=1)
def get_redis_client() -> Redis:
    return create_redis_client()


@lru_cache(maxsize=1)
def get_broker() -> dramatiq.Broker:
    """Return the Dramatiq RedisBroker configured for this process."""
    broker = RedisBroker(
        client=create_redis_client(decode_responses=False),
        namespace=DRAMATIQ_NAMESPACE,
    )
    broker.declare_queue(get_dramatiq_queue_name())
    dramatiq.set_broker(broker)
    return broker


def _decode_scan_message(message: dramatiq.Message) -> ScanQueuePayload | None:
    if not message.args:
        return None
    raw_payload = message.args[0]
    if isinstance(raw_payload, bytes):
        raw_payload = raw_payload.decode("utf-8")
    if not isinstance(raw_payload, str):
        return None
    return ScanQueuePayload.model_validate_json(raw_payload)


def enqueue_scan_job(payload: ScanQueuePayload) -> None:
    queue_name = get_dramatiq_queue_name()
    message = dramatiq.Message(
        queue_name=queue_name,
        actor_name=SCAN_ACTOR_NAME,
        args=(payload.model_dump_json(),),
        kwargs={},
        options={},
    )
    try:
        broker = get_broker()
        broker.declare_queue(queue_name)
        broker.enqueue(message)
    except (RedisError, DramatiqError, OSError) as exc:
        logger.exception(
            "Failed to enqueue scan job %s into Dramatiq queue %s",
            payload.job_id,
            queue_name,
        )
        raise ScanQueueUnavailableError() from exc


def consume_next_scan_message(
    *,
    block: bool = True,
    timeout: int | None = None,
) -> tuple[Any, Any, ScanQueuePayload] | None:
    """Fetch one Dramatiq message without auto-acking so callers can ack/nack safely."""
    settings = get_settings()
    queue_name = get_dramatiq_queue_name()
    effective_timeout_s = timeout if timeout is not None else settings.worker_poll_timeout_seconds
    timeout_ms = max(50, int(effective_timeout_s * 1000)) if block else 100

    try:
        broker = get_broker()
        broker.declare_queue(queue_name)
        consumer = broker.consume(queue_name, prefetch=1, timeout=timeout_ms)
        message_proxy = next(consumer)
    except (RedisError, DramatiqError, OSError) as exc:
        logger.exception(
            "Failed to consume scan job from Dramatiq queue %s",
            queue_name,
        )
        raise ScanQueueUnavailableError() from exc

    if message_proxy is None:
        close = getattr(consumer, "close", None)
        if callable(close):
            close()
        return None

    try:
        payload = _decode_scan_message(message_proxy._message)
    except Exception:
        consumer.nack(message_proxy)
        close = getattr(consumer, "close", None)
        if callable(close):
            close()
        raise

    if payload is None:
        consumer.ack(message_proxy)
        close = getattr(consumer, "close", None)
        if callable(close):
            close()
        return None

    return consumer, message_proxy, payload


def dequeue_scan_job(*, block: bool = True, timeout: int | None = None) -> ScanQueuePayload | None:
    """Convenience helper that fetches and immediately acks one queued scan job."""
    consumed = consume_next_scan_message(block=block, timeout=timeout)
    if consumed is None:
        return None
    consumer, message_proxy, payload = consumed
    try:
        consumer.ack(message_proxy)
    finally:
        close = getattr(consumer, "close", None)
        if callable(close):
            close()
    return payload


def list_queued_scan_jobs() -> list[ScanQueuePayload]:
    queue_name = get_dramatiq_queue_name()
    try:
        broker = get_broker()
        if isinstance(broker, StubBroker):
            queued_queue = broker.queues.get(queue_name)
            if queued_queue is None:
                return []
            raw_items = list(queued_queue.queue)
        elif isinstance(broker, RedisBroker):
            full_name = f"{broker.namespace}:{queue_name}"
            msgs_key = f"{full_name}.msgs"
            message_ids = broker.client.lrange(full_name, 0, -1)
            if not message_ids:
                return []
            raw_items = [
                raw for raw in broker.client.hmget(msgs_key, message_ids) if raw is not None
            ]
        else:
            return []
    except (RedisError, DramatiqError, OSError) as exc:
        logger.exception(
            "Failed to list queued scan jobs from Dramatiq queue %s",
            queue_name,
        )
        raise ScanQueueUnavailableError() from exc

    payloads: list[ScanQueuePayload] = []
    for raw_item in raw_items:
        message = dramatiq.Message.decode(raw_item)
        payload = _decode_scan_message(message)
        if payload is not None:
            payloads.append(payload)
    return payloads


def is_scan_job_enqueued(job_id: UUID) -> bool:
    return any(payload.job_id == job_id for payload in list_queued_scan_jobs())
