from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.schemas.admin import EmbeddingQueuePayload
from app.services import embedding_queue, semantic

logger = logging.getLogger(__name__)


def process_embedding_payload(db: Session, payload: EmbeddingQueuePayload) -> int:
    logger.info("Processing embedding job with %s chunk(s)", len(payload.chunk_ids))
    try:
        processed_chunks = semantic.build_embeddings_for_chunks(db, payload.chunk_ids)
    except Exception:
        logger.exception(
            "Embedding job failed for %s chunk(s)",
            len(payload.chunk_ids),
        )
        raise

    logger.info("Completed embedding job with %s chunk(s)", processed_chunks)
    return processed_chunks


def process_next_embedding_job(*, block: bool = True, timeout: int | None = None) -> int | None:
    payload = embedding_queue.dequeue_embedding_job(block=block, timeout=timeout)
    if payload is None:
        return None

    db = SessionLocal()
    try:
        return process_embedding_payload(db, payload)
    finally:
        db.close()