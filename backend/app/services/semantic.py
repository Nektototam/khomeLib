from __future__ import annotations

import json
import logging
import math
import re
import zlib
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import UUID

from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.models.chunk_embedding import ChunkEmbedding
from app.models.content_item import ContentItem
from app.models.content_text import ContentText
from app.models.text_chunk import TextChunk
from app.schemas.search import (
    SemanticSearchRequest,
    SemanticSearchResponse,
    SemanticSearchResultDto,
)
from app.services import runtime_text

logger = logging.getLogger(__name__)
TOKEN_PATTERN = re.compile(r"\w+")
LOCAL_HASH_FALLBACK_MODEL = "local-hash-v2"
_LEGACY_VECTOR_BACKEND_WARNING_EMITTED = False


@dataclass(slots=True)
class RetrievalHit:
    content_item: ContentItem
    text_chunk: TextChunk
    source_file_id: UUID | None
    semantic_score: float
    lexical_bonus: float
    chunk_text: str


@dataclass(slots=True)
class EmbeddingArtifact:
    model_name: str
    vector: list[float]


class SemanticEmbeddingProviderError(Exception):
    """Raised when the configured embedding provider cannot build vectors."""


def apply_content_filters(
    stmt: Select[tuple[ContentItem]],
    filters: dict[str, list[str]],
) -> Select[tuple[ContentItem]]:
    content_types = filters.get("contentType", [])
    languages = filters.get("language", [])
    if content_types:
        stmt = stmt.where(ContentItem.content_type.in_(content_types))
    if languages:
        stmt = stmt.where(ContentItem.language.in_(languages))
    return stmt


def tokenize_text(text: str) -> list[str]:
    return TOKEN_PATTERN.findall((text or "").casefold())


def normalize_text(text: str) -> str:
    return " ".join(tokenize_text(text))


def normalize_vector(vector: list[float]) -> list[float]:
    magnitude = math.sqrt(sum(value * value for value in vector))
    if magnitude == 0:
        return vector
    return [value / magnitude for value in vector]


def build_local_hash_embedding(text: str, dimensions: int) -> list[float]:
    vector = [0.0] * dimensions
    tokens = tokenize_text(text)
    if not tokens:
        return vector

    for token in tokens:
        for salt in (17, 31):
            hashed = zlib.crc32(f"{salt}:{token}".encode("utf-8"))
            index = hashed % dimensions
            sign = 1.0 if (hashed // dimensions) % 2 == 0 else -1.0
            vector[index] += sign

    return normalize_vector(vector)


def get_target_model_name() -> str:
    settings = get_settings()
    if settings.semantic_embedding_provider == "ollama":
        return f"ollama:{settings.semantic_embedding_model}"
    return settings.semantic_embedding_model


def should_use_native_pgvector(db: Session) -> bool:
    global _LEGACY_VECTOR_BACKEND_WARNING_EMITTED

    settings = get_settings()
    dialect_name = db.get_bind().dialect.name
    if dialect_name != "postgresql":
        return False

    if settings.vector_backend == "json" and not _LEGACY_VECTOR_BACKEND_WARNING_EMITTED:
        logger.warning(
            "KHOMELIB_VECTOR_BACKEND=json is deprecated; using Python retrieval fallback. "
            "Use KHOMELIB_VECTOR_BACKEND=python instead."
        )
        _LEGACY_VECTOR_BACKEND_WARNING_EMITTED = True

    return settings.resolved_vector_backend == "pgvector"


def build_embedding_text(text_chunk: TextChunk, chunk_text_value: str) -> str:
    item = text_chunk.content_item
    parts = [
        item.title,
        item.summary,
        item.annotation,
        item.description,
        text_chunk.section_label,
        chunk_text_value,
    ]
    return "\n\n".join(part.strip() for part in parts if part and part.strip())


def _embed_with_ollama(texts: list[str]) -> list[list[float]]:
    settings = get_settings()
    endpoint = f"{settings.ollama_base_url.rstrip('/')}/api/embed"
    payload = json.dumps(
        {
            "model": settings.semantic_embedding_model,
            "input": texts,
            "truncate": True,
        }
    ).encode("utf-8")
    request = Request(
        endpoint,
        data=payload,
        headers={"Accept": "application/json", "Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=settings.semantic_embedding_timeout_seconds) as response:
            body = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, OSError, TimeoutError, ValueError) as exc:
        raise SemanticEmbeddingProviderError(str(exc)) from exc

    embeddings = body.get("embeddings")
    if not isinstance(embeddings, list) or len(embeddings) != len(texts):
        raise SemanticEmbeddingProviderError("Ollama returned an unexpected embeddings payload")

    normalized_embeddings: list[list[float]] = []
    for embedding in embeddings:
        if not isinstance(embedding, list):
            raise SemanticEmbeddingProviderError("Ollama returned a malformed embedding vector")
        normalized_embeddings.append(normalize_vector([float(value) for value in embedding]))
    return normalized_embeddings


def build_embeddings(texts: list[str]) -> list[EmbeddingArtifact]:
    if not texts:
        return []

    settings = get_settings()
    if settings.semantic_embedding_provider == "ollama":
        try:
            embeddings = _embed_with_ollama(texts)
            return [
                EmbeddingArtifact(model_name=get_target_model_name(), vector=embedding)
                for embedding in embeddings
            ]
        except SemanticEmbeddingProviderError as exc:
            logger.warning(
                "Falling back to local hash embeddings because Ollama is unavailable: %s",
                exc,
            )

    return [
        EmbeddingArtifact(
            model_name=LOCAL_HASH_FALLBACK_MODEL,
            vector=build_local_hash_embedding(text, settings.semantic_embedding_dimensions),
        )
        for text in texts
    ]


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or len(right) == 0:
        return 0.0
    return float(sum(a * b for a, b in zip(left, right, strict=False)))


def calculate_lexical_bonus(
    query: str,
    content_item: ContentItem,
    text_chunk: TextChunk,
    chunk_text_value: str,
) -> float:
    query_tokens = set(tokenize_text(query))
    if not query_tokens:
        return 0.0

    normalized_query = normalize_text(query)
    normalized_title = normalize_text(content_item.title)
    title_tokens = set(tokenize_text(content_item.title))
    metadata_tokens = set(
        tokenize_text(
            " ".join(
                filter(
                    None,
                    [
                        content_item.summary,
                        content_item.annotation,
                        content_item.description,
                        text_chunk.section_label,
                        chunk_text_value,
                    ],
                )
            )
        )
    )

    title_overlap = len(query_tokens & title_tokens) / len(query_tokens)
    metadata_overlap = len(query_tokens & metadata_tokens) / len(query_tokens)
    bonus = (title_overlap * 0.35) + (metadata_overlap * 0.15)

    if normalized_query and normalized_query in normalized_title:
        bonus += 0.45
    elif title_overlap == 1.0:
        bonus += 0.2

    return bonus


def build_embeddings_for_chunks(db: Session, chunk_ids: list[UUID]) -> int:
    if not chunk_ids:
        return 0

    chunks = list(
        db.scalars(
            select(TextChunk)
            .where(TextChunk.id.in_(chunk_ids))
            .options(
                joinedload(TextChunk.chunk_embedding),
                joinedload(TextChunk.content_item),
                joinedload(TextChunk.content_text).joinedload(ContentText.source_file),
            )
        )
    )

    runtime_artifact_cache: dict[UUID | None, runtime_text.RuntimeTextArtifact | None] = {}
    chunks_with_text: list[tuple[TextChunk, str]] = []
    for chunk in chunks:
        source_file = chunk.content_text.source_file if chunk.content_text is not None else None
        source_file_id = source_file.id if source_file is not None else None
        if source_file_id not in runtime_artifact_cache:
            runtime_artifact_cache[source_file_id] = runtime_text.materialize_runtime_text_artifact(
                source_file
            )
        resolved_chunk_text = runtime_text.resolve_chunk_text(
            chunk,
            runtime_artifact_cache[source_file_id],
        )
        if not resolved_chunk_text.strip():
            chunk.embedding_status = "error"
            continue
        chunks_with_text.append((chunk, resolved_chunk_text))

    embedding_artifacts = build_embeddings(
        [
            build_embedding_text(chunk, resolved_chunk_text)
            for chunk, resolved_chunk_text in chunks_with_text
        ]
    )

    built = 0
    for (chunk, _resolved_chunk_text), embedding_artifact in zip(
        chunks_with_text,
        embedding_artifacts,
        strict=False,
    ):
        existing = chunk.chunk_embedding
        if existing is None:
            db.add(
                ChunkEmbedding(
                    chunk_id=chunk.id,
                    model_name=embedding_artifact.model_name,
                    embedding=embedding_artifact.vector,
                )
            )
        else:
            existing.model_name = embedding_artifact.model_name
            existing.embedding = embedding_artifact.vector
        chunk.embedding_status = "ready"
        built += 1

    db.commit()
    return built


def get_pending_chunk_ids(db: Session, limit: int) -> list[UUID]:
    target_model_name = get_target_model_name()
    stmt = (
        select(TextChunk.id)
        .outerjoin(ChunkEmbedding, ChunkEmbedding.chunk_id == TextChunk.id)
        .where(
            or_(
                TextChunk.embedding_status.in_(["pending", "error"]),
                ChunkEmbedding.chunk_id.is_(None),
                ChunkEmbedding.model_name != target_model_name,
            )
        )
        .order_by(TextChunk.created_at.asc())
        .limit(limit)
    )
    return list(db.scalars(stmt))


def semantic_search(db: Session, payload: SemanticSearchRequest) -> SemanticSearchResponse:
    query_embedding = build_embeddings([payload.query])[0]

    use_native_pgvector = should_use_native_pgvector(db)

    base_stmt = (
        select(TextChunk, ChunkEmbedding, ContentItem)
        .join(ChunkEmbedding, ChunkEmbedding.chunk_id == TextChunk.id)
        .join(ContentItem, ContentItem.id == TextChunk.content_item_id)
        .join(ContentText, ContentText.id == TextChunk.content_text_id)
        .where(
            ContentItem.is_deleted.is_(False),
            TextChunk.embedding_status == "ready",
            ChunkEmbedding.model_name == query_embedding.model_name,
        )
        .options(joinedload(TextChunk.content_text).joinedload(ContentText.source_file))
    )
    base_stmt = apply_content_filters(base_stmt, payload.filters)

    if use_native_pgvector:
        # PostgreSQL: use native cosine distance operator <=> for fast ANN retrieval
        query_vec = query_embedding.vector
        cosine_distance = ChunkEmbedding.embedding.cosine_distance(query_vec)
        candidate_stmt = (
            base_stmt.add_columns(cosine_distance.label("cosine_distance"))
            .order_by(cosine_distance)
            .limit(payload.limit * 3)
        )
        rows = db.execute(candidate_stmt).all()
    else:
        # SQLite and explicit Python backend: full table scan with Python cosine loop
        rows = db.execute(base_stmt).all()

    hits: list[RetrievalHit] = []
    runtime_artifact_cache: dict[UUID | None, runtime_text.RuntimeTextArtifact | None] = {}
    if use_native_pgvector:
        for text_chunk, _chunk_embedding, content_item, cosine_distance in rows:
            source_file = text_chunk.content_text.source_file if text_chunk.content_text is not None else None
            source_file_id = source_file.id if source_file is not None else None
            if source_file_id not in runtime_artifact_cache:
                runtime_artifact_cache[source_file_id] = runtime_text.materialize_runtime_text_artifact(
                    source_file
                )
            resolved_chunk_text = runtime_text.resolve_chunk_text(
                text_chunk,
                runtime_artifact_cache[source_file_id],
            )
            lexical_bonus = calculate_lexical_bonus(
                payload.query,
                content_item,
                text_chunk,
                resolved_chunk_text,
            )
            semantic_similarity = max(0.0, 1 - float(cosine_distance))
            score = semantic_similarity + lexical_bonus
            if score <= 0:
                continue
            hits.append(
                RetrievalHit(
                    content_item=content_item,
                    text_chunk=text_chunk,
                    source_file_id=source_file_id,
                    semantic_score=score,
                    lexical_bonus=lexical_bonus,
                    chunk_text=resolved_chunk_text,
                )
            )
    else:
        for text_chunk, chunk_embedding, content_item in rows:
            source_file = text_chunk.content_text.source_file if text_chunk.content_text is not None else None
            source_file_id = source_file.id if source_file is not None else None
            if source_file_id not in runtime_artifact_cache:
                runtime_artifact_cache[source_file_id] = runtime_text.materialize_runtime_text_artifact(
                    source_file
                )
            resolved_chunk_text = runtime_text.resolve_chunk_text(
                text_chunk,
                runtime_artifact_cache[source_file_id],
            )
            lexical_bonus = calculate_lexical_bonus(
                payload.query,
                content_item,
                text_chunk,
                resolved_chunk_text,
            )
            score = (
                cosine_similarity(query_embedding.vector, chunk_embedding.embedding)
                + lexical_bonus
            )
            if score <= 0:
                continue
            hits.append(
                RetrievalHit(
                    content_item=content_item,
                    text_chunk=text_chunk,
                    source_file_id=source_file_id,
                    semantic_score=score,
                    lexical_bonus=lexical_bonus,
                    chunk_text=resolved_chunk_text,
                )
            )

    hits.sort(key=lambda hit: hit.semantic_score, reverse=True)
    unique_hits: list[RetrievalHit] = []
    seen_items: set[UUID] = set()
    for hit in hits:
        if hit.content_item.id in seen_items:
            continue
        unique_hits.append(hit)
        seen_items.add(hit.content_item.id)
        if len(unique_hits) >= payload.limit:
            break

    return SemanticSearchResponse(
        query=payload.query,
        total=len(unique_hits),
        items=[
            SemanticSearchResultDto(
                content_item_id=hit.content_item.id,
                title=hit.content_item.title,
                content_type=hit.content_item.content_type,
                source_file_id=hit.source_file_id,
                chunk_id=hit.text_chunk.id,
                semantic_score=round(hit.semantic_score, 4),
                reason=(
                    "Matched semantic similarity with title-aware reranking"
                    if hit.lexical_bonus > 0
                    else "Matched semantic similarity against runtime text artifact"
                ),
                snippet=truncate_snippet(hit.chunk_text),
                locator=hit.text_chunk.locator_json or {},
            )
            for hit in unique_hits
        ],
    )


def truncate_snippet(text: str, limit: int = 220) -> str:
    normalized = re.sub(r"\s+", " ", text).strip()
    if len(normalized) <= limit:
        return normalized
    return f"{normalized[: limit - 1].rstrip()}…"