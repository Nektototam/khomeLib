"""add FTS index on content_items

Adds a GIN index on content_items using PostgreSQL full-text search (tsvector).
The search document combines title, summary, annotation, and description using
the 'simple' text-search configuration (dictionary-agnostic stemming).
A second index with the 'russian' configuration can be added later via another migration.

Revision ID: 20260403_0006
Revises: 20260402_0005
Create Date: 2026-04-03 00:00:00
"""

from __future__ import annotations

from alembic import op

revision = "20260403_0006"
down_revision = "20260402_0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # GIN index on the concatenated tsvector for full-text search using the
    # 'simple' configuration (language-agnostic, no morphological stemming).
    op.execute("""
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
    """)


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_content_items_fts_simple")
