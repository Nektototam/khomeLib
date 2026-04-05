# ruff: noqa: I001

"""scrub persisted text payloads

Revision ID: 20260405_0012
Revises: 20260405_0011
Create Date: 2026-04-05 00:12:00
"""

from __future__ import annotations

from alembic import op


revision = "20260405_0012"
down_revision = "20260405_0011"
branch_labels = None
depends_on = None


FULL_TEXT_SCRUB_SQL = """
UPDATE content_texts
SET full_text = NULL,
    updated_at = now()
WHERE full_text IS NOT NULL
  AND char_length(btrim(full_text)) > 0
"""

CHUNK_TEXT_SCRUB_SQL = """
UPDATE text_chunks
SET chunk_text = ''
WHERE char_length(btrim(chunk_text)) > 0
"""


def upgrade() -> None:
    op.execute(FULL_TEXT_SCRUB_SQL)
    op.execute(CHUNK_TEXT_SCRUB_SQL)


def downgrade() -> None:
    # Destructive data scrub: raw text content cannot be reconstructed from the migration alone.
    pass
