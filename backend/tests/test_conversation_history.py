"""Tests for the server-authoritative conversation store (spec 022, A.3 / C.1).

CRUD, recency, user-scoping and cascade delete run on SQLite for speed.
Semantic recall uses native pgvector and is exercised as a ``pg_integration``
smoke test against a live PostgreSQL instance (gated by env), never via a
Python-side cosine fallback.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.conversation import ConversationTurn
from app.services import auth as auth_service
from app.services import semantic
from app.services.conversational import conversation_store

PASSWORD = "Passw0rd!secret"


def _make_user(db_session, username: str = "reader"):
    user, _ = auth_service.register_user(db_session, username, PASSWORD)
    db_session.commit()
    return user


# --- SQLite CRUD + recency (fast unit path) ---


def test_get_or_create_creates_new_thread(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    assert conv.id is not None
    assert conv.user_id == user.id


def test_get_or_create_resolves_existing_thread(db_session) -> None:
    user = _make_user(db_session)
    first = conversation_store.get_or_create_active_conversation(db_session, user.id)
    again = conversation_store.get_or_create_active_conversation(
        db_session, user.id, conversation_id=first.id
    )
    assert again.id == first.id


def test_get_or_create_ignores_other_users_thread(db_session) -> None:
    owner = _make_user(db_session, "owner")
    intruder = _make_user(db_session, "intruder")
    owner_conv = conversation_store.get_or_create_active_conversation(db_session, owner.id)

    # Passing another user's conversation_id must create a fresh thread, not hijack.
    intruder_conv = conversation_store.get_or_create_active_conversation(
        db_session, intruder.id, conversation_id=owner_conv.id
    )
    assert intruder_conv.id != owner_conv.id
    assert intruder_conv.user_id == intruder.id


def test_append_turn_persists(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    turn = conversation_store.append_turn(db_session, conv, "user", "Привет")
    assert turn.id is not None
    assert turn.role == "user"
    assert turn.content == "Привет"
    assert turn.user_id == user.id


def test_append_turn_sanitizes_tool_trace(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    turn = conversation_store.append_turn(
        db_session,
        conv,
        "assistant",
        "Ответ",
        tool_trace={
            "provider": "template",
            "retrieval_used": True,
            "personal_summary": "private aggregated text that must not be stored",
        },
    )
    assert turn.tool_trace is not None
    assert "personal_summary" not in turn.tool_trace
    assert turn.tool_trace["provider"] == "template"
    assert turn.tool_trace["retrieval_used"] is True


def test_load_recent_turns_chronological_and_limited(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)

    base = datetime.now(UTC)
    for i in range(12):
        turn = ConversationTurn(
            conversation_id=conv.id,
            user_id=user.id,
            role="user" if i % 2 == 0 else "assistant",
            content=f"turn-{i}",
        )
        turn.created_at = base + timedelta(seconds=i)
        db_session.add(turn)
    db_session.commit()

    recent = conversation_store.load_recent_turns(db_session, conv.id, user.id, limit=8)
    assert len(recent) == 8
    # Most recent 8 (turn-4..turn-11) in chronological order
    assert [t.content for t in recent] == [f"turn-{i}" for i in range(4, 12)]


def test_load_recent_turns_is_user_scoped(db_session) -> None:
    owner = _make_user(db_session, "owner")
    intruder = _make_user(db_session, "intruder")
    conv = conversation_store.get_or_create_active_conversation(db_session, owner.id)
    conversation_store.append_turn(db_session, conv, "user", "secret")

    leaked = conversation_store.load_recent_turns(db_session, conv.id, intruder.id)
    assert leaked == []


def test_semantic_recall_returns_empty_off_postgres(db_session) -> None:
    """C.1: on SQLite there is no native pgvector — recall degrades to nothing."""
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    conversation_store.append_turn(db_session, conv, "user", "о смысле жизни")

    result = conversation_store.semantic_recall(db_session, user.id, conv.id, "смысл")
    assert result == []


def test_delete_conversation_cascades(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    conversation_store.append_turn(db_session, conv, "user", "Привет")
    conversation_store.append_turn(db_session, conv, "assistant", "Здравствуй")

    deleted = conversation_store.delete_conversation(db_session, user.id, conv.id)
    assert deleted is True
    remaining = (
        db_session.query(ConversationTurn)
        .filter(ConversationTurn.conversation_id == conv.id)
        .all()
    )
    assert remaining == []


def test_delete_conversation_is_user_scoped(db_session) -> None:
    owner = _make_user(db_session, "owner")
    intruder = _make_user(db_session, "intruder")
    conv = conversation_store.get_or_create_active_conversation(db_session, owner.id)

    assert conversation_store.delete_conversation(db_session, intruder.id, conv.id) is False


def test_rewind_last_turns_drops_assistant(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    base = datetime.now(UTC)
    conversation_store.append_turn(db_session, conv, "user", "Вопрос")
    assistant = conversation_store.append_turn(db_session, conv, "assistant", "Ответ")
    assistant.created_at = base + timedelta(seconds=1)
    db_session.commit()

    conversation_store.rewind_last_turns(db_session, conv.id, user.id, ("assistant",))

    remaining = conversation_store.load_turns(db_session, conv.id, user.id, limit=10)
    assert [t.role for t in remaining] == ["user"]
    assert remaining[0].content == "Вопрос"


def test_rewind_last_turns_drops_exchange(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    conversation_store.append_turn(db_session, conv, "user", "Первый")
    conversation_store.append_turn(db_session, conv, "assistant", "Ответ 1")
    conversation_store.append_turn(db_session, conv, "user", "Второй")
    conversation_store.append_turn(db_session, conv, "assistant", "Ответ 2")

    conversation_store.rewind_last_turns(
        db_session, conv.id, user.id, ("assistant", "user")
    )

    remaining = conversation_store.load_turns(db_session, conv.id, user.id, limit=10)
    assert [t.content for t in remaining] == ["Первый", "Ответ 1"]


def test_rewind_last_turns_rejects_role_mismatch(db_session) -> None:
    user = _make_user(db_session)
    conv = conversation_store.get_or_create_active_conversation(db_session, user.id)
    conversation_store.append_turn(db_session, conv, "user", "Только вопрос")

    with pytest.raises(conversation_store.ConversationRewindError):
        conversation_store.rewind_last_turns(
            db_session, conv.id, user.id, ("assistant",)
        )

    remaining = conversation_store.load_turns(db_session, conv.id, user.id, limit=10)
    assert [t.content for t in remaining] == ["Только вопрос"]


# --- Native pgvector semantic recall (live PostgreSQL smoke test) ---

SMOKE_ENV = "KHOMELIB_RUN_PG_SMOKE_TESTS"
REQUIRE_ENV = "KHOMELIB_REQUIRE_PG_SMOKE_TESTS"
DATABASE_ENV = "KHOMELIB_PG_TEST_DATABASE_URL"


def _smoke_enabled() -> bool:
    return os.getenv(SMOKE_ENV, "").strip() == "1"


def _smoke_required() -> bool:
    return os.getenv(REQUIRE_ENV, "").strip() == "1"


def _current_alembic_head() -> str:
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    heads = ScriptDirectory.from_config(Config("alembic.ini")).get_heads()
    assert len(heads) == 1, f"Expected a single Alembic head, got {heads}"
    return heads[0]


def _database_url() -> str:
    return (
        os.getenv(DATABASE_ENV)
        or os.getenv("KHOMELIB_DATABASE_URL")
        or get_settings().database_url
    )


@pytest.mark.pg_integration
@pytest.mark.skipif(
    not (_smoke_enabled() or _smoke_required()),
    reason=(
        "Live PostgreSQL smoke tests are disabled. "
        f"Set {SMOKE_ENV}=1 to run this test."
    ),
)
def test_postgres_semantic_recall_finds_related_turn(monkeypatch) -> None:
    database_url = _database_url()
    assert database_url.startswith("postgresql"), (
        "PG smoke test requires a PostgreSQL SQLAlchemy URL via "
        f"{DATABASE_ENV} or KHOMELIB_DATABASE_URL."
    )

    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_PROVIDER", "local-hash")
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_MODEL", semantic.LOCAL_HASH_FALLBACK_MODEL)
    monkeypatch.setenv("KHOMELIB_SEMANTIC_EMBEDDING_DIMENSIONS", "64")
    monkeypatch.setenv("KHOMELIB_VECTOR_BACKEND", "pgvector")
    get_settings.cache_clear()

    engine = create_engine(database_url, future=True)
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            revision = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            expected_revision = _current_alembic_head()
            assert revision == expected_revision, (
                f"PG smoke test requires alembic head {expected_revision}, "
                f"found {revision}. Run alembic upgrade head."
            )

            with Session(bind=connection, future=True) as session:
                user = _make_user(session, f"pg-recall-{uuid4().hex[:8]}")
                conv = conversation_store.get_or_create_active_conversation(session, user.id)

                related = conversation_store.append_turn(
                    session, conv, "user", "Я размышляю о Übermensch и сверхчеловеке у Ницше"
                )
                conversation_store.append_turn(
                    session, conv, "assistant", "Рецепт борща с пампушками"
                )

                assert semantic.should_use_native_pgvector(session) is True

                recalled = conversation_store.semantic_recall(
                    session,
                    user.id,
                    conv.id,
                    "сверхчеловек Ницше",
                    top_k=1,
                )
                assert len(recalled) == 1
                assert recalled[0].id == related.id
        finally:
            transaction.rollback()
            engine.dispose()
            get_settings.cache_clear()
