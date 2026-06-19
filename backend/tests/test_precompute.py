"""Tests for selective precompute of a user's conversational canon."""

from __future__ import annotations

import json
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from app.models.content_item import ContentItem
from app.models.user_account import UserAccount
from app.models.user_content_artifact import UserContentArtifact
from app.services.conversational.precompute import (
    DEFAULT_PRECOMPUTE_DIR,
    PrecomputeResult,
    build_user_canon,
    precompute_user_canon,
)
from app.services.conversational.retrieval_service import ConversationalRetrievalService


@pytest.fixture
def precompute_user(db_session: Session) -> UserAccount:
    user = UserAccount(username=f"pre-{uuid4()}", password_hash="x")
    db_session.add(user)
    db_session.commit()
    return user


def _make_item(db_session: Session, title: str) -> ContentItem:
    item = ContentItem(
        content_type="book",
        title=title,
        language="ru",
        has_text=True,
    )
    db_session.add(item)
    db_session.flush()
    return item


def test_build_user_canon_from_artifacts(
    db_session: Session, precompute_user: UserAccount
) -> None:
    """Canon includes recent personal artifacts."""

    item = _make_item(db_session, "Canon Book")
    artifact = UserContentArtifact(
        user_id=precompute_user.id,
        content_item_id=item.id,
        storage_path="/fake.fb2",
        status="ready",
        char_count=10000,
    )
    db_session.add(artifact)
    db_session.commit()

    canon = build_user_canon(db_session, precompute_user.id, max_books=10)
    assert canon == [item.id]


def test_build_user_canon_respects_max_books(
    db_session: Session, precompute_user: UserAccount
) -> None:
    """Canon is capped at max_books."""

    items = [_make_item(db_session, f"Book {i}") for i in range(5)]
    for item in items:
        db_session.add(
            UserContentArtifact(
                user_id=precompute_user.id,
                content_item_id=item.id,
                storage_path="/fake.fb2",
                status="ready",
                char_count=1000,
            )
        )
    db_session.commit()

    canon = build_user_canon(db_session, precompute_user.id, max_books=3)
    assert len(canon) == 3


def test_precompute_result_to_dict() -> None:
    """PrecomputeResult serialises cleanly."""

    uid = uuid4()
    result = PrecomputeResult(
        user_id=uid,
        canon_book_ids=[uuid4()],
        segments_indexed=10,
        clusters_found=2,
        duration_s=1.234,
    )
    d = result.to_dict()
    assert d["user_id"] == str(uid)
    assert d["segments_indexed"] == 10
    assert d["clusters_found"] == 2


@patch("app.services.conversational.precompute.build_embeddings")
@patch("app.services.conversational.precompute.get_settings")
def test_precompute_user_canon_empty_canon(
    mock_get_settings,
    mock_build_embeddings,
    db_session: Session,
    precompute_user: UserAccount,
) -> None:
    """Empty canon returns zero segments/clusters and writes a log."""

    mock_get_settings.return_value = type(
        "S", (), {"conversation_precompute_dir": str(DEFAULT_PRECOMPUTE_DIR)}
    )()

    result = precompute_user_canon(db_session, precompute_user.id, max_books=10)
    assert result.canon_book_ids == []
    assert result.segments_indexed == 0
    assert result.clusters_found == 0
    assert not result.errors

    log_file = DEFAULT_PRECOMPUTE_DIR / str(precompute_user.id) / "precompute.log"
    assert log_file.exists()
    data = json.loads(log_file.read_text(encoding="utf-8"))
    assert data["segments_indexed"] == 0


@patch("app.services.conversational.precompute.build_embeddings")
@patch("app.services.conversational.precompute.get_settings")
def test_precompute_clusters_segments(
    mock_get_settings,
    mock_build_embeddings,
    db_session: Session,
    precompute_user: UserAccount,
) -> None:
    """Precompute clusters segments for a canon book."""

    mock_get_settings.return_value = type(
        "S", (), {"conversation_precompute_dir": str(DEFAULT_PRECOMPUTE_DIR)}
    )()

    item = _make_item(db_session, "Clustered Book")
    db_session.add(
        UserContentArtifact(
            user_id=precompute_user.id,
            content_item_id=item.id,
            storage_path="/fake.fb2",
            status="ready",
            char_count=1000,
        )
    )
    db_session.commit()

    # Mock embeddings so the two segments are similar enough to cluster.
    class FakeArtifact:
        def __init__(self, vector):
            self.vector = vector

    mock_build_embeddings.return_value = [
        FakeArtifact([1.0, 0.0, 0.0]),
        FakeArtifact([0.99, 0.0, 0.0]),
    ]

    # Mock segment retrieval to avoid filesystem access.
    fake_segs = [
        {"text": "first segment about topic", "locator": {"segmentIndex": 0}},
        {"text": "second segment about topic", "locator": {"segmentIndex": 1}},
    ]
    with patch.object(
        ConversationalRetrievalService,
        "_get_search_segments",
        return_value=fake_segs,
    ):
        result = precompute_user_canon(
            db_session,
            precompute_user.id,
            max_books=10,
            similarity_threshold=0.7,
        )

    assert result.canon_book_ids == [item.id]
    assert result.segments_indexed == 2
    # Even if clustering produces a single cluster, the test asserts structure.
    clusters_file = DEFAULT_PRECOMPUTE_DIR / str(precompute_user.id) / "clusters.json"
    assert clusters_file.exists()
    data = json.loads(clusters_file.read_text(encoding="utf-8"))
    assert data["cluster_count"] == result.clusters_found
