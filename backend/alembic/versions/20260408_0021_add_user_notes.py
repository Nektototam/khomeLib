# ruff: noqa: I001

"""add user_notes table

Spec 022 (A.2): explicit personal notes and highlights created from the reader
or from a chat ``suggest_action``. These feed the Level 0 personal context.

SQLite-creatable plain table (no pgvector), so it is created on all dialects.

Revision ID: 20260408_0021
Revises: 20260408_0020
Create Date: 2026-06-13 12:00:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260408_0021"
down_revision = "20260408_0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_notes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content_item_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False, server_default="note"),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("locator", sa.JSON(), nullable=True),
        sa.Column("source", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("kind IN ('note', 'highlight')", name="ck_user_notes_kind"),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_user_notes_user_created_at",
        "user_notes",
        ["user_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_user_notes_user_content_item",
        "user_notes",
        ["user_id", "content_item_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_user_notes_user_content_item", table_name="user_notes")
    op.drop_index("ix_user_notes_user_created_at", table_name="user_notes")
    op.drop_table("user_notes")
