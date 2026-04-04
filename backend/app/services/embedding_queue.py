from __future__ import annotations

import logging
from functools import lru_cache

from redis import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.schemas.admin import EmbeddingQueuePayload

logger = logging.getLogger(__name__)


class EmbeddingQueueUnavailableError(Exception):
    """Raised when the embedding queue cannot be reached."""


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
        retry_on_timeout=False,
    )


@lru_cache(maxsize=1)
def get_redis_client() -> Redis:
    return create_redis_client()


def enqueue_embedding_job(payload: EmbeddingQueuePayload) -> None:
    settings = get_settings()
    try:
        get_redis_client().rpush(settings.embedding_queue_name, payload.model_dump_json())
    except RedisError as exc:
        logger.exception(
            "Failed to enqueue embedding job with %s chunk(s) into Redis queue %s",
            len(payload.chunk_ids),
            settings.embedding_queue_name,
        )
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
            blocking_client = create_redis_client(socket_timeout=float(effective_timeout) + 1.0)
            try:
                item = blocking_client.blpop(
                    settings.embedding_queue_name,
                    timeout=effective_timeout,
                )
            finally:
                blocking_client.close()
            if item is None:
                return None
            _, raw_payload = item
        else:
            raw_payload = get_redis_client().lpop(settings.embedding_queue_name)
            if raw_payload is None:
                return None
    except RedisError as exc:
        logger.exception(
            "Failed to dequeue embedding job from Redis queue %s",
            settings.embedding_queue_name,
        )
        raise EmbeddingQueueUnavailableError() from exc

    return EmbeddingQueuePayload.model_validate_json(raw_payload)