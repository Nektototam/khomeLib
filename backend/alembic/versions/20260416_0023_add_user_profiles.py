# ruff: noqa: I001

"""add user_profiles table

Spec 022 (C.3): persisted user profile for the conversational companion.
Stores derived long-term signals (recurring themes, preferences, engagement
patterns) that the memory service builds. One row per user.

SQLite-creatable plain table (no pgvector).

Revision ID: 20260416_0023
Revises: 20260408_0022
Create Date: 2026-06-16 10:00:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260416_0023"
down_revision = "20260408_0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("profile_json", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["user_accounts.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id"),
    )


def downgrade() -> None:
    op.drop_table("user_profiles")
