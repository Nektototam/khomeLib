from __future__ import annotations

import logging
import math
import re
import zlib
from dataclasses import dataclass
from uuid import UUID

import httpx
from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session, selectinload
from tenacity import retry, retry_if_exception, stop_after_attempt, wait_exponential

from app.core.config import get_settings
from app.models.content_item import ContentItem
from app.schemas.search import (
    SemanticSearchRequest,
    SemanticSearchResponse,
    SemanticSearchResultDto,
)

logger = logging.getLogger(__name__)
TOKEN_PATTERN = re.compile(r"\w+")
LOCAL_HASH_FALLBACK_MODEL = "local-hash-v2"
JSON_CONTENT_TYPE = "application/json"


@dataclass(slots=True)
class RetrievalHit:
    content_item: ContentItem
    source_file_id: UUID | None
    semantic_score: float
    lexical_bonus: float
    source_text: str


@dataclass(slots=True)
class EmbeddingArtifact:
    model_name: str
    vector: list[float]


class SemanticEmbeddingProviderError(Exception):
    """Raised when the configured embedding provider cannot build vectors."""


class SemanticRerankProviderError(Exception):
    """Raised when the configured rerank provider cannot reorder results."""


def should_use_native_pgvector(db: Session) -> bool:
    settings = get_settings()
    if settings.resolved_vector_backend != "pgvector":
        return False

    bind = db.get_bind()
    dialect_name = getattr(getattr(bind, "dialect", None), "name", "")
    return dialect_name == "postgresql"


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
    if settings.semantic_embedding_provider == "nekto":
        return f"nekto:{settings.semantic_embedding_model}"
    return settings.semantic_embedding_model


def _is_retryable_http_error(exc: BaseException) -> bool:
    if isinstance(exc, (httpx.ConnectError, httpx.ReadTimeout, httpx.ConnectTimeout)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in {429, 500, 502, 503, 504}
    return False


def _post_json_with_retry(
    url: str,
    *,
    payload: dict[str, object],
    headers: dict[str, str],
    timeout: float,
) -> dict[str, object]:
    @retry(
        retry=retry_if_exception(_is_retryable_http_error),
        stop=stop_after_attempt(2),
        wait=wait_exponential(multiplier=0.25, min=0.25, max=2.0),
        reraise=True,
    )
    def _send() -> httpx.Response:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(url, json=payload, headers=headers)
            response.raise_for_status()
            return response

    response = _send()
    body = response.json()
    if not isinstance(body, dict):
        raise ValueError("Expected JSON object response")
    return body


def _embed_with_ollama(texts: list[str]) -> list[list[float]]:
    settings = get_settings()
    endpoint = f"{settings.ollama_base_url.rstrip('/')}/api/embed"
    payload = {
        "model": settings.semantic_embedding_model,
        "input": texts,
        "truncate": True,
    }
    headers = {
        "Accept": JSON_CONTENT_TYPE,
        "Content-Type": JSON_CONTENT_TYPE,
    }

    try:
        body = _post_json_with_retry(
            endpoint,
            payload=payload,
            headers=headers,
            timeout=settings.semantic_embedding_timeout_seconds,
        )
    except (httpx.HTTPError, OSError, ValueError) as exc:
        raise SemanticEmbeddingProviderError(str(exc)) from exc

    embeddings = body.get("embeddings")
    if not isinstance(embeddings, list) or len(embeddings) != len(texts):
        raise SemanticEmbeddingProviderError(
            "Ollama returned an unexpected embeddings payload"
        )

    normalized_embeddings: list[list[float]] = []
    for embedding in embeddings:
        if not isinstance(embedding, list):
            raise SemanticEmbeddingProviderError("Ollama returned a malformed embedding vector")
        normalized_embeddings.append(normalize_vector([float(value) for value in embedding]))
    return normalized_embeddings


def _embed_with_nekto(texts: list[str]) -> list[list[float]]:
    settings = get_settings()
    endpoint = f"{settings.nekto_ai_base_url.rstrip('/')}/v1/embeddings"
    payload = {
        "model": settings.semantic_embedding_model,
        "input": texts,
        "dimensions": settings.semantic_embedding_dimensions,
    }
    headers = {
        "Accept": JSON_CONTENT_TYPE,
        "Content-Type": JSON_CONTENT_TYPE,
        "Authorization": f"Bearer {settings.nekto_ai_api_key}",
        "X-Project-Id": "khomeLib",
    }

    try:
        body = _post_json_with_retry(
            endpoint,
            payload=payload,
            headers=headers,
            timeout=settings.semantic_embedding_timeout_seconds,
        )
    except (httpx.HTTPError, OSError, ValueError) as exc:
        raise SemanticEmbeddingProviderError(str(exc)) from exc

    data = body.get("data")
    if not isinstance(data, list) or len(data) != len(texts):
        raise SemanticEmbeddingProviderError(
            "nekto-ai returned an unexpected embeddings payload"
        )

    normalized_embeddings: list[list[float]] = []
    for item in data:
        embedding = item.get("embedding") if isinstance(item, dict) else None
        if not isinstance(embedding, list):
            raise SemanticEmbeddingProviderError(
                "nekto-ai returned a malformed embedding vector"
            )
        normalized_embeddings.append(normalize_vector([float(value) for value in embedding]))
    return normalized_embeddings


def _build_openrouter_headers() -> dict[str, str]:
    settings = get_settings()
    api_key = settings.openrouter_api_key.strip()
    if not api_key:
        raise SemanticRerankProviderError(
            "OpenRouter API key is not configured. "
            "Set KHOMELIB_OPENROUTER_API_KEY."
        )

    headers = {
        "Accept": "application/json",
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    if settings.openrouter_site_url.strip():
        headers["HTTP-Referer"] = settings.openrouter_site_url.strip()
    if settings.openrouter_site_name.strip():
        headers["X-OpenRouter-Title"] = settings.openrouter_site_name.strip()
    return headers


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
    elif settings.semantic_embedding_provider == "nekto":
        try:
            embeddings = _embed_with_nekto(texts)
            return [
                EmbeddingArtifact(model_name=get_target_model_name(), vector=embedding)
                for embedding in embeddings
            ]
        except SemanticEmbeddingProviderError as exc:
            logger.warning(
                "Falling back to local hash embeddings because nekto-ai is unavailable: %s",
                exc,
            )

    return [
        EmbeddingArtifact(
            model_name=LOCAL_HASH_FALLBACK_MODEL,
            vector=build_local_hash_embedding(text, settings.semantic_embedding_dimensions),
        )
        for text in texts
    ]


def _rerank_with_openrouter(
    *,
    query: str,
    hits: list[RetrievalHit],
) -> list[RetrievalHit]:
    settings = get_settings()
    if not hits:
        return []

    top_window_size = min(settings.semantic_rerank_max_documents, len(hits))
    top_window = hits[:top_window_size]
    endpoint = f"{settings.openrouter_base_url.rstrip('/')}/rerank"
    request_payload = {
        "model": settings.semantic_rerank_model,
        "query": query,
        "documents": [
            truncate_snippet(hit.source_text, limit=1200)
            for hit in top_window
        ],
        "top_n": top_window_size,
    }

    try:
        payload = _post_json_with_retry(
            endpoint,
            payload=request_payload,
            headers=_build_openrouter_headers(),
            timeout=settings.semantic_rerank_timeout_seconds,
        )
    except httpx.HTTPStatusError as exc:
        details = exc.response.text
        raise SemanticRerankProviderError(details or str(exc)) from exc
    except (httpx.HTTPError, OSError, ValueError) as exc:
        raise SemanticRerankProviderError(str(exc)) from exc

    results = payload.get("results")
    if not isinstance(results, list):
        raise SemanticRerankProviderError(
            "OpenRouter returned an unexpected rerank payload"
        )

    reranked_window = _collect_reranked_hits(top_window, results)
    return reranked_window + hits[top_window_size:]


def _collect_reranked_hits(
    top_window: list[RetrievalHit],
    results: list[object],
) -> list[RetrievalHit]:
    reranked_window: list[RetrievalHit] = []
    seen_indexes: set[int] = set()
    for result in results:
        if not isinstance(result, dict):
            continue
        index = result.get("index")
        if not isinstance(index, int):
            continue
        if index < 0 or index >= len(top_window) or index in seen_indexes:
            continue
        relevance_score = float(result.get("relevance_score", 0.0))
        hit = top_window[index]
        hit.semantic_score += relevance_score
        reranked_window.append(hit)
        seen_indexes.add(index)

    for index, hit in enumerate(top_window):
        if index not in seen_indexes:
            reranked_window.append(hit)
    return reranked_window


def _maybe_rerank_hits(
    *,
    query: str,
    hits: list[RetrievalHit],
) -> list[RetrievalHit]:
    settings = get_settings()
    if settings.semantic_rerank_provider != "openrouter" or len(hits) < 2:
        return hits

    try:
        return _rerank_with_openrouter(query=query, hits=hits)
    except SemanticRerankProviderError as exc:
        logger.warning(
            "Falling back to local retrieval ranking because OpenRouter rerank failed: %s",
            exc,
        )
        return hits


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or len(right) == 0:
        return 0.0
    return float(sum(a * b for a, b in zip(left, right, strict=False)))


def build_item_semantic_text(content_item: ContentItem) -> str:
    parts = [
        content_item.title,
        content_item.summary,
        content_item.annotation,
        content_item.description,
        content_item.searchable_metadata_text,
    ]
    return "\n\n".join(part.strip() for part in parts if part and part.strip())


def calculate_lexical_bonus(query: str, content_item: ContentItem, source_text: str) -> float:
    query_tokens = set(tokenize_text(query))
    if not query_tokens:
        return 0.0

    normalized_query = normalize_text(query)
    normalized_title = normalize_text(content_item.title)
    title_tokens = set(tokenize_text(content_item.title))
    metadata_tokens = set(tokenize_text(source_text))

    title_overlap = len(query_tokens & title_tokens) / len(query_tokens)
    metadata_overlap = len(query_tokens & metadata_tokens) / len(query_tokens)
    bonus = (title_overlap * 0.4) + (metadata_overlap * 0.2)

    if normalized_query and normalized_query in normalized_title:
        bonus += 0.45
    elif title_overlap >= 0.999999:
        bonus += 0.2

    return bonus


def build_candidate_stmt(db: Session, payload: SemanticSearchRequest) -> Select[tuple[ContentItem]]:
    stmt = (
        select(ContentItem)
        .where(ContentItem.is_deleted.is_(False))
        .options(
            selectinload(ContentItem.content_files),
        )
    )
    stmt = apply_content_filters(stmt, payload.filters)

    tokens = [token for token in tokenize_text(payload.query) if len(token) >= 2][:6]
    if tokens:
        try:
            is_pg = db.get_bind().dialect.name == "postgresql"
        except Exception:
            is_pg = False

        if is_pg:
            # On PostgreSQL, use the GIN FTS index to fetch candidates instantly at scale.
            # This is 1000x faster than doing multiple unindexed ILIKEs across 680k rows.
            from sqlalchemy import func
            prefix_query = " | ".join(f"{token}" for token in tokens)
            search_col = func.coalesce(ContentItem.searchable_metadata_text, "")
            fts_clause = func.to_tsvector("simple", search_col).op("@@")(
                func.to_tsquery("simple", prefix_query)
            )
            stmt = stmt.where(fts_clause)
        else:
            token_filters = []
            for token in tokens:
                pattern = f"%{token}%"
                token_filters.append(
                    or_(
                        ContentItem.title.ilike(pattern),
                        ContentItem.summary.ilike(pattern),
                        ContentItem.annotation.ilike(pattern),
                        ContentItem.description.ilike(pattern),
                        ContentItem.searchable_metadata_text.ilike(pattern),
                    )
                )
            stmt = stmt.where(or_(*token_filters))

    return stmt.order_by(ContentItem.updated_at.desc())


def get_source_file_id(content_item: ContentItem) -> UUID | None:
    for content_file in content_item.content_files:
        if content_file.is_primary:
            return content_file.id
    return content_item.content_files[0].id if content_item.content_files else None


def semantic_search(db: Session, payload: SemanticSearchRequest) -> SemanticSearchResponse:
    query_embedding = build_embeddings([payload.query])[0]
    candidate_limit = min(max(payload.limit * 25, 100), 400)
    candidate_items = list(db.scalars(build_candidate_stmt(db, payload).limit(candidate_limit)))

    if not candidate_items:
        fallback_stmt = apply_content_filters(
            select(ContentItem)
            .where(ContentItem.is_deleted.is_(False))
            .options(
                selectinload(ContentItem.content_files),
            )
            .order_by(ContentItem.updated_at.desc()),
            payload.filters,
        )
        candidate_items = list(db.scalars(fallback_stmt.limit(max(payload.limit * 10, 50))))

    prepared_candidates: list[tuple[ContentItem, str]] = []
    for content_item in candidate_items:
        source_text = build_item_semantic_text(content_item)
        if source_text:
            prepared_candidates.append((content_item, source_text))

    content_embeddings = []
    batch_size = 64
    texts_to_embed = [source_text for _, source_text in prepared_candidates]
    for start in range(0, len(texts_to_embed), batch_size):
        content_embeddings.extend(build_embeddings(texts_to_embed[start : start + batch_size]))

    hits: list[RetrievalHit] = []
    for (content_item, source_text), content_embedding in zip(
        prepared_candidates, content_embeddings, strict=True
    ):
        lexical_bonus = calculate_lexical_bonus(payload.query, content_item, source_text)
        score = cosine_similarity(query_embedding.vector, content_embedding.vector) + lexical_bonus
        if score <= 0:
            continue
        hits.append(
            RetrievalHit(
                content_item=content_item,
                source_file_id=get_source_file_id(content_item),
                semantic_score=score,
                lexical_bonus=lexical_bonus,
                source_text=source_text,
            )
        )

    hits.sort(key=lambda hit: hit.semantic_score, reverse=True)
    hits = _maybe_rerank_hits(query=payload.query, hits=hits)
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
                semantic_score=round(hit.semantic_score, 4),
                reason=(
                    "Matched title and catalog metadata similarity"
                    if hit.lexical_bonus > 0
                    else "Matched catalog metadata similarity"
                ),
                snippet=truncate_snippet(hit.source_text),
                locator={},
            )
            for hit in unique_hits
        ],
    )


def truncate_snippet(text: str, limit: int = 220) -> str:
    normalized = re.sub(r"\s+", " ", text).strip()
    if len(normalized) <= limit:
        return normalized
    return f"{normalized[: limit - 1].rstrip()}…"
