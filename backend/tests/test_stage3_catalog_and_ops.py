from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core import version as version_core
from app.main import _resolve_request_id
from app.models.content_file import ContentFile
from app.models.content_item import ContentItem
from app.models.storage_root import StorageRoot
from app.models.user_account import UserAccount
from app.schemas.auth import LoginRequest, RegisterRequest
from app.services import content_items as content_items_service
from app.services import storage_roots as storage_roots_service
from app.services.conversational import conversation_store


def test_list_content_items_single_pass_facets_and_sql_fast_path(
    db_session: Session,
) -> None:
    sr = StorageRoot(
        name="Catalog Root",
        source_type="local",
        root_path=r"D:\Stage3Catalog",
        is_enabled=True,
    )
    db_session.add(sr)
    db_session.flush()

    samples = [
        ("The Republic", "en", 1999, "fb2", "Plato"),
        ("Symposium", "en", 2005, "epub", "Plato"),
        ("Nicomachean Ethics", "ru", 2005, "fb2", "Aristotle"),
    ]
    for idx, (title, lang, year, fmt, author) in enumerate(samples):
        item = ContentItem(
            storage_root_id=sr.id,
            content_type="book",
            title=title,
            language=lang,
            publication_year=year,
            is_deleted=False,
        )
        db_session.add(item)
        db_session.flush()
        db_session.add(
            ContentFile(
                content_item_id=item.id,
                storage_root_id=sr.id,
                relative_path=f"book_{idx}.{fmt}",
                file_name=f"book_{idx}.{fmt}",
                media_format=fmt,
                file_size_bytes=100,
                is_primary=True,
                is_available=True,
                raw_metadata_json={"author": author, "genres": ["philosophy"]},
            )
        )
    db_session.commit()

    # Single-pass self-excluding facets: filtering language=en still shows ru in language facet
    items, total, facets, _ = content_items_service.list_content_items(
        db_session,
        language="en",
    )
    assert total == 2
    assert {i.title for i in items} == {"The Republic", "Symposium"}
    assert {b.value: b.count for b in facets.languages} == {"en": 2, "ru": 1}
    assert {b.value: b.count for b in facets.years} == {"1999": 1, "2005": 1}

    # SQL fast-path with include_facets=False skips scanning unrelated items
    fast_items, fast_total, fast_facets, fast_diag = content_items_service.list_content_items(
        db_session,
        language="ru",
        publication_year=2005,
        media_format="fb2",
        include_facets=False,
    )
    assert fast_total == 1
    assert len(fast_items) == 1
    assert fast_items[0].title == "Nicomachean Ethics"
    assert fast_facets.languages == []
    assert fast_diag.scanned_items == 1
    assert fast_diag.facet_build_ms == 0.0


def test_list_conversations_scopes_turn_counts_by_user(db_session: Session) -> None:
    u1 = UserAccount(username="user1", password_hash="h1", is_active=True)
    u2 = UserAccount(username="user2", password_hash="h2", is_active=True)
    db_session.add_all([u1, u2])
    db_session.flush()

    c1 = conversation_store.get_or_create_active_conversation(db_session, u1.id)
    conversation_store.append_turn(db_session, c1, "user", "Hi")
    conversation_store.append_turn(db_session, c1, "assistant", "Hello")

    c2 = conversation_store.get_or_create_active_conversation(db_session, u2.id)
    conversation_store.append_turn(db_session, c2, "user", "Other user")

    u1_rows = conversation_store.list_conversations(db_session, u1.id)
    u2_rows = conversation_store.list_conversations(db_session, u2.id)
    assert [(conv.id, count) for conv, count in u1_rows] == [(c1.id, 2)]
    assert [(conv.id, count) for conv, count in u2_rows] == [(c2.id, 1)]


def test_storage_root_stats_counts_real_files_and_parse_errors(db_session: Session) -> None:
    sr = StorageRoot(
        name="Stats Root",
        source_type="local",
        root_path=r"D:\StatsRoot",
        is_enabled=True,
    )
    db_session.add(sr)
    db_session.flush()

    book = ContentItem(storage_root_id=sr.id, content_type="book", title="Book", is_deleted=False)
    doc = ContentItem(storage_root_id=sr.id, content_type="document", title="Doc", is_deleted=False)
    db_session.add_all([book, doc])
    db_session.flush()

    db_session.add_all(
        [
            ContentFile(
                content_item_id=book.id,
                storage_root_id=sr.id,
                relative_path="a.fb2",
                file_name="a.fb2",
                extract_status="indexed",
                file_size_bytes=10,
            ),
            ContentFile(
                content_item_id=doc.id,
                storage_root_id=sr.id,
                relative_path="b.pdf",
                file_name="b.pdf",
                extract_status="error",
                file_size_bytes=10,
            ),
        ]
    )
    db_session.commit()

    stats = storage_roots_service.get_storage_root_stats(db_session, sr.id)
    assert stats.books_count == 1
    assert stats.documents_count == 1
    assert stats.files_count == 2
    assert stats.parse_errors_count == 1


def test_auth_password_max_length_and_request_id_sanitization() -> None:
    too_long = "x" * 129
    with pytest.raises(ValidationError):
        RegisterRequest(username="alice", password=too_long)
    with pytest.raises(ValidationError):
        LoginRequest(username="alice", password=too_long)

    bad_req = SimpleNamespace(headers={"X-Request-ID": "bad\r\nid\ninjected"})
    resolved = _resolve_request_id(bad_req)  # type: ignore[arg-type]
    assert "\r" not in resolved and "\n" not in resolved
    assert len(resolved) == 36

    valid_id = "req-123_abc:xyz"
    good_req = SimpleNamespace(headers={"X-Request-ID": valid_id})
    assert _resolve_request_id(good_req) == valid_id  # type: ignore[arg-type]


def test_version_fallback_and_diverging_alembic_heads(tmp_path: Path, monkeypatch) -> None:
    version_core.reset_product_version_cache()
    monkeypatch.setattr(version_core, "VERSION_MANIFEST_PATH", tmp_path / "missing-version.json")
    fallback_version = version_core.get_product_version()
    assert fallback_version
    version_core.reset_product_version_cache()

    surface = version_core.VersionSurfaceDescriptor(
        id="alembic-head",
        category="database",
        sync_mode="validate",
        path="backend/alembic.ini",
        format="derived",
        selector="alembic-head",
        description="Single Alembic head",
    )
    manifest = version_core.VersionManifest(
        product_version="1.1.0-beta",
        surfaces=(surface,),
        manifest_path=tmp_path / "version.json",
        repo_root=tmp_path,
    )
    monkeypatch.setattr(
        version_core,
        "_read_surface_observed_value",
        lambda _s, _m: "head_a, head_b",
    )
    result = version_core._check_surface(surface, manifest)
    assert result.status == "fail"
    assert "diverging" in result.message
    _ = (datetime.now(UTC) - timedelta(days=1), uuid4())
