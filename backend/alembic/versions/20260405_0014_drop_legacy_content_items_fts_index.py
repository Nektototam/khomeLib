"""drop legacy content_items FTS index

Revision ID: 20260405_0014
Revises: 20260405_0013
Create Date: 2026-04-05 19:40:00
"""

from __future__ import annotations

from alembic import op


revision = "20260405_0014"
down_revision = "20260405_0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_content_items_fts_simple")


def downgrade() -> None:
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_content_items_fts_simple
        ON content_items
        USING GIN (
            to_tsvector(
                'simple',
                coalesce(title, '') || ' ' ||
                coalesce(summary, '') || ' ' ||
                coalesce(annotation, '') || ' ' ||
                coalesce(description, '')
            )
        )
        """
    )
