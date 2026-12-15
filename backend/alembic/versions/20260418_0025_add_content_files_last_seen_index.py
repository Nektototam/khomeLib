"""Add composite index on content_files(storage_root_id, last_seen_at) for reconciliation."""

from __future__ import annotations

from alembic import op

revision = "20260418_0025"
down_revision = "20260417_0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_content_files_storage_root_last_seen_at",
        "content_files",
        ["storage_root_id", "last_seen_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_content_files_storage_root_last_seen_at",
        table_name="content_files",
    )
