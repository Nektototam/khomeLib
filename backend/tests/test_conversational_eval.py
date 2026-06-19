"""Evaluation tests for the conversational core (Phase 3).

These tests verify retrieval quality, attribution honesty, and cross-book
synthesis integrity as golden/contract tests.
"""

from unittest.mock import patch
from uuid import uuid4

from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.user_content_artifact import UserContentArtifact
from app.services.conversational.polyphony import (
    MIN_ATTRIBUTED_SOURCES,
    build_voices,
    is_cross_book,
)
from app.services.conversational.retrieval_service import (
    ConversationalRetrievalService,
    RetrievalHit,
    knowledge_level_for_source,
)

# --- E.2: Cross-book attribution guard ---


def test_cross_book_requires_minimum_attributed_sources() -> None:
    """E.2 contract: cross-book synthesis is rejected when fewer than
    MIN_ATTRIBUTED_SOURCES (2) distinct books contribute voices."""

    # A single book's hits — must NOT qualify as cross-book.
    class FakeHit:
        def __init__(self, cid, title, snippet="", score=0.5):
            self.content_item_id = cid
            self.title = title
            self.snippet = snippet
            self.score = score
            self.source = "fine"
            self.knowledge_level = "personal_read"
            self.locator = {"segmentIndex": 0}

    single_book_id = str(uuid4())
    hits_single = [
        FakeHit(single_book_id, "Book A", "passage 1"),
        FakeHit(single_book_id, "Book A", "passage 2"),
    ]
    voices = build_voices(hits_single)
    assert not is_cross_book(voices), "Single book must not pass as cross-book"

    # Two distinct books — qualifies for cross-book.
    book_a = str(uuid4())
    book_b = str(uuid4())
    hits_multi = [
        FakeHit(book_a, "Book A", "passage from A"),
        FakeHit(book_b, "Book B", "passage from B"),
    ]
    voices_multi = build_voices(hits_multi)
    assert is_cross_book(voices_multi), "Two distinct books should qualify"
    assert len(voices_multi) >= MIN_ATTRIBUTED_SOURCES


def test_cross_book_voices_carry_attribution() -> None:
    """E.2 contract: every voice in a cross-book synthesis has a content_item_id,
    title, and at least one snippet or locator for attribution."""

    class FakeHit:
        def __init__(self, cid, title, snippet, locator):
            self.content_item_id = cid
            self.title = title
            self.snippet = snippet
            self.locator = locator
            self.score = 0.8
            self.source = "fine"
            self.knowledge_level = "personal_read"

    hits = [
        FakeHit(str(uuid4()), "Zarathustra", "fragment 1", {"segmentIndex": 5}),
        FakeHit(str(uuid4()), "Republic", "fragment 2", {"segmentIndex": 12}),
        FakeHit(str(uuid4()), "Meditations", "fragment 3", {"segmentIndex": 1}),
    ]
    voices = build_voices(hits)
    assert is_cross_book(voices)

    for voice in voices:
        # Every voice must have attribution data (E.2 contract)
        assert voice.content_item_id, "Voice must have a content_item_id"
        assert voice.title, "Voice must have a title"
        assert voice.snippets or voice.locators, (
            "Voice must carry at least one snippet or locator for attribution"
        )


# --- E.1: Knowledge level honesty ---


def test_knowledge_level_mapping_completeness() -> None:
    """E.1: all internal source types map to honest levels; unknown defaults safe."""

    expected = {
        "fine": "personal_read",
        "personal": "personal_owned",
        "ondemand-fine": "ondemand",
        "coarse": "metadata_only",
    }
    for source, level in expected.items():
        assert knowledge_level_for_source(source) == level

    # Unknown sources never over-claim
    assert knowledge_level_for_source("weird") == "metadata_only"
    assert knowledge_level_for_source("") == "metadata_only"


def test_retrieval_hit_auto_assigns_knowledge_level() -> None:
    """E.1: RetrievalHit auto-assigns knowledge_level from source on creation."""

    hit = RetrievalHit(
        content_item_id=uuid4(),
        title="Test",
        snippet="snippet",
        source="ondemand-fine",
    )
    assert hit.knowledge_level == "ondemand"

    hit_personal = RetrievalHit(
        content_item_id=uuid4(),
        title="Test",
        snippet="snippet",
        source="fine",
    )
    assert hit_personal.knowledge_level == "personal_read"


# --- B.1: Embedding-based retrieval quality ---


def test_embedding_scoring_prefers_semantically_similar(db_session: Session) -> None:
    """B.1: embedding-based scoring ranks semantically relevant chunks higher
    than unrelated ones when the embedding provider is available."""

    settings = type("Settings", (), {"conversation_cache_ttl_minutes": 45})()
    svc = ConversationalRetrievalService(db=db_session, settings=settings)

    # The _batch_score_segments method should give higher scores to related text
    query = "философия Ницше о сверхчеловеке"
    texts = [
        "Ницше развивал концепцию Übermensch как преодоление человеческих ограничений.",
        "Рецепт борща: нарезать свёклу, добавить капусту, варить два часа.",
        "Философия сверхчеловека — центральная тема Заратустры, её развитие.",
    ]

    scores = svc._batch_score_segments(query, texts)
    assert len(scores) == 3

    # Related texts (index 0, 2) should score higher than unrelated (index 1)
    assert scores[0] > scores[1], "Related text should score higher than borsch recipe"
    assert scores[2] > scores[1], "Philosophy text should score higher than borsch recipe"


# --- Retrieval hierarchy: personal always first ---


def test_personal_hits_have_highest_priority(db_session: Session) -> None:
    """Level 0 (personal) hits always appear before coarse/fine results."""

    user_id = uuid4()
    item = ContentItem(
        content_type="book",
        title="Так говорил Заратустра",
        language="ru",
        summary="Ницше о сверхчеловеке",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()

    artifact = UserContentArtifact(
        user_id=user_id,
        content_item_id=item.id,
        storage_path="/fake/path.fb2",
        status="ready",
        char_count=50000,
    )
    db_session.add(artifact)
    db_session.commit()

    settings = type("Settings", (), {"conversation_cache_ttl_minutes": 45})()
    svc = ConversationalRetrievalService(db=db_session, settings=settings)

    import asyncio

    # Patch semantic_search to avoid needing real pgvector
    with patch("app.services.semantic.semantic_search", return_value=type("R", (), {"items": []})()):
        ctx = asyncio.run(
            svc.retrieve_context(user_id=user_id, query="Ницше")
        )

    # Personal hit must be present and first
    assert ctx.hits
    first_hit = ctx.hits[0]
    assert first_hit.source == "personal"
    assert first_hit.knowledge_level == "personal_owned"
    assert first_hit.score == 1.0  # strong personal boost
