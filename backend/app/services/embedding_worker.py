from __future__ import annotations

from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.schemas.admin import EmbeddingQueuePayload
from app.services import embedding_queue, semantic


def process_embedding_payload(db: Session, payload: EmbeddingQueuePayload) -> int:
    return semantic.build_embeddings_for_chunks(db, payload.chunk_ids)


def process_next_embedding_job(*, block: bool = True, timeout: int | None = None) -> int | None:
    payload = embedding_queue.dequeue_embedding_job(block=block, timeout=timeout)
    if payload is None:
        return None

    db = SessionLocal()
    try:
        return process_embedding_payload(db, payload)
    finally:
        db.close()