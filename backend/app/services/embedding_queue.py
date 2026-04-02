from __future__ import annotations

from functools import lru_cache

from redis import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.schemas.admin import EmbeddingQueuePayload


class EmbeddingQueueUnavailableError(Exception):
    """Raised when the embedding queue cannot be reached."""


@lru_cache(maxsize=1)
def get_redis_client() -> Redis:
    settings = get_settings()
    return Redis.from_url(settings.redis_url, decode_responses=True)


def enqueue_embedding_job(payload: EmbeddingQueuePayload) -> None:
    settings = get_settings()
    try:
        get_redis_client().rpush(settings.embedding_queue_name, payload.model_dump_json())
    except RedisError as exc:
        raise EmbeddingQueueUnavailableError() from exc


def dequeue_embedding_job(
    *,
    block: bool = True,
    timeout: int | None = None,
) -> EmbeddingQueuePayload | None:
    settings = get_settings()
    effective_timeout = timeout or settings.worker_poll_timeout_seconds

    try:
        if block:
            item = get_redis_client().blpop(
                settings.embedding_queue_name,
                timeout=effective_timeout,
            )
            if item is None:
                return None
            _, raw_payload = item
        else:
            raw_payload = get_redis_client().lpop(settings.embedding_queue_name)
            if raw_payload is None:
                return None
    except RedisError as exc:
        raise EmbeddingQueueUnavailableError() from exc

    return EmbeddingQueuePayload.model_validate_json(raw_payload)