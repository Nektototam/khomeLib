"""add normalized archive reference columns to content files

Revision ID: 20260408_0018
Revises: 20260407_0017
Create Date: 2026-04-08 10:30:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "20260408_0018"
down_revision = "20260407_0017"
branch_labels = None
depends_on = None


ARCHIVE_MEMBER_DELIMITER = "::"


def upgrade() -> None:
    op.add_column(
        "content_files",
        sa.Column("archive_relative_path", sa.Text(), nullable=True),
    )
    op.add_column(
        "content_files",
        sa.Column("archive_member_path", sa.Text(), nullable=True),
    )

    op.execute(
        sa.text(
            """
            UPDATE content_files
            SET archive_relative_path = split_part(relative_path, :delimiter, 1),
                archive_member_path = split_part(relative_path, :delimiter, 2)
            WHERE position(:delimiter in relative_path) > 0
              AND archive_relative_path IS NULL
              AND archive_member_path IS NULL
            """
        ).bindparams(delimiter=ARCHIVE_MEMBER_DELIMITER)
    )

    op.create_index(
        "ix_content_files_storage_root_archive_relative_path",
        "content_files",
        ["storage_root_id", "archive_relative_path"],
        postgresql_where=sa.text("archive_relative_path IS NOT NULL"),
    )
    op.create_index(
        "ix_content_files_storage_root_archive_member_path",
        "content_files",
        ["storage_root_id", "archive_relative_path", "archive_member_path"],
        postgresql_where=sa.text(
            "archive_relative_path IS NOT NULL AND archive_member_path IS NOT NULL"
        ),
    )


def downgrade() -> None:
    op.drop_index(
        "ix_content_files_storage_root_archive_member_path",
        table_name="content_files",
    )
    op.drop_index(
        "ix_content_files_storage_root_archive_relative_path",
        table_name="content_files",
    )
    op.drop_column("content_files", "archive_member_path")
    op.drop_column("content_files", "archive_relative_path")
