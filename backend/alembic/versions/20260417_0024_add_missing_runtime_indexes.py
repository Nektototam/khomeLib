"""Add missing runtime B-tree indexes for catalog queries, worker stats, and session/artifact lookups."""

from __future__ import annotations

from alembic import op

revision = "20260417_0024"
down_revision = "20260416_0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_content_items_storage_root_id",
        "content_items",
        ["storage_root_id"],
        unique=False,
    )
    op.create_index(
        "ix_content_items_is_deleted_title",
        "content_items",
        ["is_deleted", "title"],
        unique=False,
    )
    op.create_index(
        "ix_content_items_is_deleted_updated_at",
        "content_items",
        ["is_deleted", "updated_at"],
        unique=False,
    )
    op.create_index(
        "ix_content_files_storage_root_id",
        "content_files",
        ["storage_root_id"],
        unique=False,
    )
    op.create_index(
        "ix_content_files_extract_status",
        "content_files",
        ["extract_status"],
        unique=False,
    )
    op.create_index(
        "ix_user_sessions_expires_at",
        "user_sessions",
        ["expires_at"],
        unique=False,
    )
    op.create_index(
        "ix_user_content_artifacts_user_last_accessed_at",
        "user_content_artifacts",
        ["user_id", "last_accessed_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_user_content_artifacts_user_last_accessed_at",
        table_name="user_content_artifacts",
    )
    op.drop_index("ix_user_sessions_expires_at", table_name="user_sessions")
    op.drop_index("ix_content_files_extract_status", table_name="content_files")
    op.drop_index("ix_content_files_storage_root_id", table_name="content_files")
    op.drop_index("ix_content_items_is_deleted_updated_at", table_name="content_items")
    op.drop_index("ix_content_items_is_deleted_title", table_name="content_items")
    op.drop_index("ix_content_items_storage_root_id", table_name="content_items")
