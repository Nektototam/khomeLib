# ruff: noqa: I001

"""add conversational memory tables

Spec 022 (A.3): server-authoritative conversation history in PostgreSQL,
superseding the JSONL prototype. Adds:
- conversations (threads)
- conversation_turns (messages)
- conversation_turn_embeddings (native pgvector VECTOR(64) for semantic recall)

The embeddings table is created here only (not modelled in ORM Base), mirroring
chunk_embeddings, so the ORM models stay SQLite-creatable for unit tests while
semantic recall uses native pgvector on PostgreSQL.

Revision ID: 20260408_0020
Revises: 20260408_0019
Create Date: 2026-06-13 09:00:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260408_0020"
down_revision = "20260408_0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "conversations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.Text(), nullable=True),
        sa.Column("content_item_id", sa.Uuid(), nullable=True),
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_conversations_user_last_activity_at",
        "conversations",
        ["user_id", "last_activity_at"],
        unique=False,
    )

    op.create_table(
        "conversation_turns",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("tool_trace", sa.JSON(), nullable=True),
        sa.Column("sources", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("role IN ('user', 'assistant')", name="ck_conversation_turns_role"),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_conversation_turns_conversation_created_at",
        "conversation_turns",
        ["conversation_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_conversation_turns_user_created_at",
        "conversation_turns",
        ["user_id", "created_at"],
        unique=False,
    )

    # Native pgvector table for semantic recall over past turns. Created only on
    # PostgreSQL; mirrors chunk_embeddings (VECTOR(64), HNSW cosine ops).
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.create_table(
        "conversation_turn_embeddings",
        sa.Column("turn_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("model_name", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["turn_id"], ["conversation_turns.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("turn_id"),
    )
    op.execute(
        "ALTER TABLE conversation_turn_embeddings "
        "ADD COLUMN embedding vector(64) NOT NULL"
    )
    op.execute(
        "CREATE INDEX ix_conversation_turn_embeddings_user "
        "ON conversation_turn_embeddings (user_id)"
    )
    op.execute(
        "CREATE INDEX ix_conversation_turn_embeddings_embedding_hnsw "
        "ON conversation_turn_embeddings USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_conversation_turn_embeddings_embedding_hnsw")
        op.execute("DROP INDEX IF EXISTS ix_conversation_turn_embeddings_user")
        op.drop_table("conversation_turn_embeddings")

    op.drop_index(
        "ix_conversation_turns_user_created_at",
        table_name="conversation_turns",
    )
    op.drop_index(
        "ix_conversation_turns_conversation_created_at",
        table_name="conversation_turns",
    )
    op.drop_table("conversation_turns")

    op.drop_index(
        "ix_conversations_user_last_activity_at",
        table_name="conversations",
    )
    op.drop_table("conversations")
