"""add content texts and text chunks

Revision ID: 20260401_0004
Revises: 20260401_0003
Create Date: 2026-04-01 17:00:00
"""
from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision = "20260401_0004"
down_revision = "20260401_0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "content_texts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("content_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_file_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("text_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("extraction_method", sa.Text(), nullable=True),
        sa.Column("language", sa.Text(), nullable=True),
        sa.Column("full_text", sa.Text(), nullable=True),
        sa.Column("char_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("token_estimate", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_file_id"], ["content_files.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_file_id", name="uq_content_texts_source_file_id"),
    )
    op.create_index("ix_content_texts_content_item_id", "content_texts", ["content_item_id"])

    op.create_table(
        "text_chunks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("content_text_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("content_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("section_label", sa.Text(), nullable=True),
        sa.Column(
            "locator_json",
            sa.JSON(),
            server_default=sa.text("'{}'::json"),
            nullable=False,
        ),
        sa.Column("chunk_text", sa.Text(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=True),
        sa.Column("char_end", sa.Integer(), nullable=True),
        sa.Column("token_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("embedding_status", sa.Text(), server_default="pending", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "embedding_status IN ('pending', 'ready', 'error', 'skipped')",
            name="ck_text_chunks_embedding_status",
        ),
        sa.ForeignKeyConstraint(["content_text_id"], ["content_texts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "content_text_id",
            "chunk_index",
            name="uq_text_chunks_text_chunk_index",
        ),
    )
    op.create_index("ix_text_chunks_content_item_id", "text_chunks", ["content_item_id"])
    op.create_index("ix_text_chunks_embedding_status", "text_chunks", ["embedding_status"])


def downgrade() -> None:
    op.drop_index("ix_text_chunks_embedding_status", table_name="text_chunks")
    op.drop_index("ix_text_chunks_content_item_id", table_name="text_chunks")
    op.drop_table("text_chunks")
    op.drop_index("ix_content_texts_content_item_id", table_name="content_texts")
    op.drop_table("content_texts")
