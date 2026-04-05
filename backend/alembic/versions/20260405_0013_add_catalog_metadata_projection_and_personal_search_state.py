# ruff: noqa: I001

"""add catalog metadata projection and personal search state

Revision ID: 20260405_0013
Revises: 20260405_0012
Create Date: 2026-04-05 02:13:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260405_0013"
down_revision = "20260405_0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "content_items",
        sa.Column("searchable_metadata_text", sa.Text(), nullable=True),
    )
    op.execute(
        """
        UPDATE content_items
        SET searchable_metadata_text = trim(
            coalesce(title, '') || ' ' ||
            coalesce(summary, '') || ' ' ||
            coalesce(annotation, '') || ' ' ||
            coalesce(description, '')
        )
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_content_items_searchable_metadata_fts
        ON content_items
        USING GIN (to_tsvector('simple', coalesce(searchable_metadata_text, '')))
        """
    )

    op.drop_constraint(
        "ck_user_content_artifacts_status",
        "user_content_artifacts",
        type_="check",
    )
    op.create_check_constraint(
        "ck_user_content_artifacts_status",
        "user_content_artifacts",
        "status IN ('ready', 'stale', 'error')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_user_content_artifacts_status",
        "user_content_artifacts",
        type_="check",
    )
    op.create_check_constraint(
        "ck_user_content_artifacts_status",
        "user_content_artifacts",
        "status IN ('ready', 'error')",
    )
    op.execute("DROP INDEX IF EXISTS ix_content_items_searchable_metadata_fts")
    op.drop_column("content_items", "searchable_metadata_text")
