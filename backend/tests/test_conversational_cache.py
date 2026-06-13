"""Tests for the transient on-demand conversation cache (spec 022, B.1-B.4).

Covers the pure cache-layer helpers in retrieval_service:
- Session-scoped layout (user/conversation/book).
- content_hash invalidation (B.2).
- TTL eviction by inactivity (B.3) + last_access_at touch.
- Background-style sweep of expired directories.

These tests are DB-free: helpers operate on an explicit base path (tmp_path).
"""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

from app.services.conversational.retrieval_service import (
    DEFAULT_CONVERSATION_SCOPE,
    compute_source_content_hash,
    conversation_cache_dir,
    read_cache_segments,
    sweep_expired_conversation_caches,
    write_cache_segments,
)

_SEGMENTS = [
    {"locator": {"segmentIndex": 0}, "text": "first paragraph"},
    {"locator": {"segmentIndex": 1}, "text": "second paragraph"},
]


def test_conversation_cache_dir_default_scope(tmp_path) -> None:
    user_id = uuid4()
    item_id = uuid4()
    path = conversation_cache_dir(user_id, item_id, base=tmp_path)
    assert path == tmp_path / str(user_id) / DEFAULT_CONVERSATION_SCOPE / str(item_id)


def test_conversation_cache_dir_explicit_conversation(tmp_path) -> None:
    user_id = uuid4()
    item_id = uuid4()
    conv_id = uuid4()
    path = conversation_cache_dir(user_id, item_id, conversation_id=conv_id, base=tmp_path)
    assert path == tmp_path / str(user_id) / str(conv_id) / str(item_id)


def test_compute_source_content_hash_prefers_sha256() -> None:
    cf = SimpleNamespace(hash_sha256="abc123", relative_path="a", file_size_bytes=10)
    assert compute_source_content_hash(cf) == "abc123"


def test_compute_source_content_hash_composite_fallback_is_stable() -> None:
    mtime = datetime(2026, 1, 1, tzinfo=UTC)
    cf = SimpleNamespace(
        hash_sha256=None,
        relative_path="books/x.fb2",
        file_size_bytes=4242,
        file_mtime=mtime,
    )
    first = compute_source_content_hash(cf)
    second = compute_source_content_hash(cf)
    assert first.startswith("composite:")
    assert first == second  # deterministic

    cf_changed = SimpleNamespace(
        hash_sha256=None,
        relative_path="books/x.fb2",
        file_size_bytes=9999,  # size changed
        file_mtime=mtime,
    )
    assert compute_source_content_hash(cf_changed) != first


def test_write_then_read_hit_within_ttl(tmp_path) -> None:
    cache_dir = tmp_path / "u" / "_session" / "book"
    write_cache_segments(cache_dir, _SEGMENTS, "hash-1")

    assert (cache_dir / "segments.json").exists()
    assert (cache_dir / "meta.json").exists()

    got = read_cache_segments(cache_dir, "hash-1", ttl_minutes=45)
    assert got == _SEGMENTS


def test_read_touches_last_access_at(tmp_path) -> None:
    cache_dir = tmp_path / "u" / "_session" / "book"
    created = datetime(2026, 6, 13, 10, 0, tzinfo=UTC)
    write_cache_segments(cache_dir, _SEGMENTS, "hash-1", now=created)

    later = created + timedelta(minutes=10)
    got = read_cache_segments(cache_dir, "hash-1", ttl_minutes=45, now=later)
    assert got == _SEGMENTS

    meta = json.loads((cache_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["last_access_at"] == later.isoformat()
    assert meta["created_at"] == created.isoformat()  # created unchanged


def test_read_miss_on_expired_ttl(tmp_path) -> None:
    cache_dir = tmp_path / "u" / "_session" / "book"
    created = datetime(2026, 6, 13, 10, 0, tzinfo=UTC)
    write_cache_segments(cache_dir, _SEGMENTS, "hash-1", now=created)

    stale = created + timedelta(minutes=46)  # past 45-min TTL
    assert read_cache_segments(cache_dir, "hash-1", ttl_minutes=45, now=stale) is None


def test_read_miss_on_hash_mismatch(tmp_path) -> None:
    cache_dir = tmp_path / "u" / "_session" / "book"
    write_cache_segments(cache_dir, _SEGMENTS, "hash-1")
    # Source file changed -> different hash -> invalidate (B.2).
    assert read_cache_segments(cache_dir, "hash-2", ttl_minutes=45) is None


def test_read_miss_on_missing_files(tmp_path) -> None:
    cache_dir = tmp_path / "u" / "_session" / "book"  # never written
    assert read_cache_segments(cache_dir, "hash-1", ttl_minutes=45) is None


def test_sweep_removes_only_expired(tmp_path) -> None:
    now = datetime(2026, 6, 13, 12, 0, tzinfo=UTC)

    fresh_dir = conversation_cache_dir(uuid4(), uuid4(), base=tmp_path)
    write_cache_segments(fresh_dir, _SEGMENTS, "h", now=now - timedelta(minutes=5))

    expired_dir = conversation_cache_dir(uuid4(), uuid4(), base=tmp_path)
    write_cache_segments(expired_dir, _SEGMENTS, "h", now=now - timedelta(minutes=90))

    removed = sweep_expired_conversation_caches(base=tmp_path, ttl_minutes=45, now=now)

    assert removed == 1
    assert fresh_dir.exists()
    assert not expired_dir.exists()


def test_sweep_empty_base_returns_zero(tmp_path) -> None:
    assert sweep_expired_conversation_caches(base=tmp_path / "missing", ttl_minutes=45) == 0
