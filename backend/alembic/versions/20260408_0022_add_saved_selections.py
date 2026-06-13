# ruff: noqa: I001

"""add saved_selections table

Spec 022 (A.2): a user's flat saved selection / reading list, populated from the
catalog/reader or from a chat ``suggest_action`` (add_to_selection). One entry
per content item per user.

SQLite-creatable plain table (no pgvector), so it is created on all dialects.

Revision ID: 20260408_0022
Revises: 20260408_0021
Create Date: 2026-06-13 14:30:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260408_0022"
down_revision = "20260408_0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "saved_selections",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content_item_id", sa.Uuid(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("source", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id",
            "content_item_id",
            name="uq_saved_selections_user_content_item",
        ),
    )
    op.create_index(
        "ix_saved_selections_user_created_at",
        "saved_selections",
        ["user_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_saved_selections_user_created_at", table_name="saved_selections")
    op.drop_table("saved_selections")
