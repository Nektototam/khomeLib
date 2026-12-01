from __future__ import annotations

import logging
from functools import lru_cache
from uuid import UUID

from redis import Redis
from redis.backoff import NoBackoff
from redis.exceptions import RedisError
from redis.retry import Retry

from app.core.config import get_settings
from app.schemas.admin import ScanQueuePayload

logger = logging.getLogger(__name__)


class ScanQueueUnavailableError(Exception):
    """Raised when the scan queue cannot be reached."""


def create_redis_client(*, socket_timeout: float | None = None) -> Redis:
    settings = get_settings()
    effective_socket_timeout = (
        settings.redis_socket_timeout_seconds
        if socket_timeout is None
        else max(settings.redis_socket_timeout_seconds, socket_timeout)
    )
    return Redis.from_url(
        settings.redis_url,
        decode_responses=True,
        socket_connect_timeout=settings.redis_socket_connect_timeout_seconds,
        socket_timeout=effective_socket_timeout,
        retry=Retry(NoBackoff(), 0),
    )


@lru_cache(maxsize=1)
def get_redis_client() -> Redis:
    return create_redis_client()


def enqueue_scan_job(payload: ScanQueuePayload) -> None:
    settings = get_settings()
    try:
        get_redis_client().rpush(settings.scan_queue_name, payload.model_dump_json())
    except RedisError as exc:
        logger.exception(
            "Failed to enqueue scan job %s into Redis queue %s",
            payload.job_id,
            settings.scan_queue_name,
        )
        raise ScanQueueUnavailableError() from exc


def dequeue_scan_job(*, block: bool = True, timeout: int | None = None) -> ScanQueuePayload | None:
    settings = get_settings()
    effective_timeout = timeout or settings.worker_poll_timeout_seconds

    try:
        if block:
            blocking_client = create_redis_client(socket_timeout=float(effective_timeout) + 1.0)
            try:
                item = blocking_client.blpop(
                    settings.scan_queue_name,
                    timeout=effective_timeout,
                )
            finally:
                blocking_client.close()
            if item is None:
                return None
            _, raw_payload = item
        else:
            raw_payload = get_redis_client().lpop(settings.scan_queue_name)
            if raw_payload is None:
                return None
    except RedisError as exc:
        logger.exception(
            "Failed to dequeue scan job from Redis queue %s",
            settings.scan_queue_name,
        )
        raise ScanQueueUnavailableError() from exc

    return ScanQueuePayload.model_validate_json(raw_payload)


def list_queued_scan_jobs() -> list[ScanQueuePayload]:
    settings = get_settings()
    try:
        raw_items = get_redis_client().lrange(settings.scan_queue_name, 0, -1)
    except RedisError as exc:
        logger.exception(
            "Failed to list queued scan jobs from Redis queue %s",
            settings.scan_queue_name,
        )
        raise ScanQueueUnavailableError() from exc

    return [ScanQueuePayload.model_validate_json(raw_payload) for raw_payload in raw_items]


def is_scan_job_enqueued(job_id: UUID) -> bool:
    return any(payload.job_id == job_id for payload in list_queued_scan_jobs())
