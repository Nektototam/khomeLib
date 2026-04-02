from __future__ import annotations

from functools import lru_cache

from redis import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.schemas.admin import ScanQueuePayload


class ScanQueueUnavailableError(Exception):
    """Raised when the scan queue cannot be reached."""


@lru_cache(maxsize=1)
def get_redis_client() -> Redis:
    settings = get_settings()
    return Redis.from_url(settings.redis_url, decode_responses=True)


def enqueue_scan_job(payload: ScanQueuePayload) -> None:
    settings = get_settings()
    try:
        get_redis_client().rpush(settings.scan_queue_name, payload.model_dump_json())
    except RedisError as exc:
        raise ScanQueueUnavailableError() from exc


def dequeue_scan_job(*, block: bool = True, timeout: int | None = None) -> ScanQueuePayload | None:
    settings = get_settings()
    effective_timeout = timeout or settings.worker_poll_timeout_seconds

    try:
        if block:
            item = get_redis_client().blpop(settings.scan_queue_name, timeout=effective_timeout)
            if item is None:
                return None
            _, raw_payload = item
        else:
            raw_payload = get_redis_client().lpop(settings.scan_queue_name)
            if raw_payload is None:
                return None
    except RedisError as exc:
        raise ScanQueueUnavailableError() from exc

    return ScanQueuePayload.model_validate_json(raw_payload)
