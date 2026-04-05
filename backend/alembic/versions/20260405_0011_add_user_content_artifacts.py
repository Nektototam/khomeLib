# ruff: noqa: I001

"""add user content artifacts

Revision ID: 20260405_0011
Revises: 20260405_0010
Create Date: 2026-04-05 00:11:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260405_0011"
down_revision = "20260405_0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_content_artifacts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content_item_id", sa.Uuid(), nullable=False),
        sa.Column("source_file_id", sa.Uuid(), nullable=True),
        sa.Column("storage_path", sa.Text(), nullable=False),
        sa.Column("source_signature", sa.Text(), nullable=True),
        sa.Column("media_format", sa.Text(), nullable=True),
        sa.Column("mime_type", sa.Text(), nullable=True),
        sa.Column("language", sa.Text(), nullable=True),
        sa.Column("extraction_method", sa.Text(), nullable=True),
        sa.Column("char_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("prepared_segment_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'ready'")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("status IN ('ready', 'error')", name="ck_user_content_artifacts_status"),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_file_id"], ["content_files.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "content_item_id", name="uq_user_content_artifacts_user_content_item"),
    )
    op.create_index(
        "ix_user_content_artifacts_user_id",
        "user_content_artifacts",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_user_content_artifacts_content_item_id",
        "user_content_artifacts",
        ["content_item_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_user_content_artifacts_content_item_id", table_name="user_content_artifacts")
    op.drop_index("ix_user_content_artifacts_user_id", table_name="user_content_artifacts")
    op.drop_table("user_content_artifacts")