# ruff: noqa: I001

"""add user lyceum trail entries

Revision ID: 20260407_0017
Revises: 20260406_0016
Create Date: 2026-04-07 08:30:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260407_0017"
down_revision = "20260406_0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_lyceum_trail_entries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content_item_id", sa.Uuid(), nullable=True),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=True),
        sa.Column("fragment", sa.Text(), nullable=True),
        sa.Column("place_label", sa.Text(), nullable=True),
        sa.Column("place_hint", sa.Text(), nullable=True),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("source_titles_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("source_session_id", sa.Text(), nullable=True),
        sa.Column("source_message_id", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("saved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("mode IN ('book', 'passage')", name="ck_user_lyceum_trail_entries_mode"),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "source_message_id", name="uq_user_lyceum_trail_entries_user_message"),
    )
    op.create_index(
        "ix_user_lyceum_trail_entries_user_created_at",
        "user_lyceum_trail_entries",
        ["user_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_user_lyceum_trail_entries_user_saved_at",
        "user_lyceum_trail_entries",
        ["user_id", "saved_at"],
        unique=False,
    )
    op.create_index(
        "ix_user_lyceum_trail_entries_content_item_id",
        "user_lyceum_trail_entries",
        ["content_item_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_user_lyceum_trail_entries_content_item_id", table_name="user_lyceum_trail_entries")
    op.drop_index("ix_user_lyceum_trail_entries_user_saved_at", table_name="user_lyceum_trail_entries")
    op.drop_index("ix_user_lyceum_trail_entries_user_created_at", table_name="user_lyceum_trail_entries")
    op.drop_table("user_lyceum_trail_entries")