"""drop legacy chunk tables and rename search segment counter

Revision ID: 20260406_0015
Revises: 20260405_0014
Create Date: 2026-04-06 08:05:00
"""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op


revision = "20260406_0015"
down_revision = "20260405_0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    dialect_name = bind.dialect.name

    with op.batch_alter_table("user_content_artifacts") as batch_op:
        batch_op.alter_column(
            "prepared_segment_count",
            new_column_name="search_segment_count",
            existing_type=sa.Integer(),
            existing_nullable=False,
            existing_server_default=sa.text("0"),
        )

    if dialect_name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_chunk_embeddings_embedding_hnsw")

    op.drop_table("chunk_embeddings")
    op.drop_index("ix_text_chunks_embedding_status", table_name="text_chunks")
    op.drop_index("ix_text_chunks_content_item_id", table_name="text_chunks")
    op.drop_table("text_chunks")


def downgrade() -> None:
    bind = op.get_bind()
    dialect_name = bind.dialect.name

    with op.batch_alter_table("user_content_artifacts") as batch_op:
        batch_op.alter_column(
            "search_segment_count",
            new_column_name="prepared_segment_count",
            existing_type=sa.Integer(),
            existing_nullable=False,
            existing_server_default=sa.text("0"),
        )

    uuid_type = postgresql.UUID(as_uuid=True) if dialect_name == "postgresql" else sa.Uuid()
    locator_type = postgresql.JSONB(astext_type=sa.Text()) if dialect_name == "postgresql" else sa.JSON()

    op.create_table(
        "text_chunks",
        sa.Column("id", uuid_type, nullable=False),
        sa.Column("content_text_id", uuid_type, nullable=False),
        sa.Column("content_item_id", uuid_type, nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("section_label", sa.Text(), nullable=True),
        sa.Column("locator_json", locator_type, nullable=False, server_default=sa.text("'{}'")),
        sa.Column("chunk_text", sa.Text(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=True),
        sa.Column("char_end", sa.Integer(), nullable=True),
        sa.Column("token_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("embedding_status", sa.Text(), nullable=False, server_default=sa.text("'pending'")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "embedding_status IN ('pending', 'ready', 'error', 'skipped')",
            name="ck_text_chunks_embedding_status",
        ),
        sa.ForeignKeyConstraint(["content_text_id"], ["content_texts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("content_text_id", "chunk_index", name="uq_text_chunks_text_chunk_index"),
    )
    op.create_index("ix_text_chunks_content_item_id", "text_chunks", ["content_item_id"])
    op.create_index("ix_text_chunks_embedding_status", "text_chunks", ["embedding_status"])

    if dialect_name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
        op.execute(
            """
            CREATE TABLE chunk_embeddings (
                chunk_id UUID PRIMARY KEY REFERENCES text_chunks(id) ON DELETE CASCADE,
                model_name TEXT NOT NULL,
                embedding vector(64) NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )
        op.execute(
            "CREATE INDEX ix_chunk_embeddings_embedding_hnsw "
            "ON chunk_embeddings USING hnsw (embedding vector_cosine_ops)"
        )
    else:
        op.create_table(
            "chunk_embeddings",
            sa.Column("chunk_id", sa.Uuid(), nullable=False),
            sa.Column("model_name", sa.Text(), nullable=False),
            sa.Column("embedding", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.func.now(),
            ),
            sa.Column(
                "updated_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.func.now(),
            ),
            sa.ForeignKeyConstraint(["chunk_id"], ["text_chunks.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("chunk_id"),
        )