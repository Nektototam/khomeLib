# ruff: noqa: I001

"""add content file exports

Revision ID: 20260406_0016
Revises: 20260406_0015
Create Date: 2026-04-06 01:16:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260406_0016"
down_revision = "20260406_0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "content_file_exports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("content_file_id", sa.Uuid(), nullable=False),
        sa.Column("source_signature", sa.Text(), nullable=False),
        sa.Column("source_hash_sha256", sa.Text(), nullable=True),
        sa.Column("target_format", sa.Text(), nullable=False),
        sa.Column("delivery_profile", sa.Text(), nullable=False),
        sa.Column("converter_name", sa.Text(), nullable=False),
        sa.Column("converter_version", sa.Text(), nullable=True),
        sa.Column("storage_path", sa.Text(), nullable=True),
        sa.Column("file_name", sa.Text(), nullable=True),
        sa.Column("mime_type", sa.Text(), nullable=True),
        sa.Column("file_size_bytes", sa.BIGINT(), nullable=False, server_default=sa.text("0")),
        sa.Column("status", sa.Text(), nullable=False, server_default=sa.text("'pending'")),
        sa.Column("error_code", sa.Text(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_accessed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'ready', 'error', 'stale', 'unsupported')",
            name="ck_content_file_exports_status",
        ),
        sa.ForeignKeyConstraint(["content_file_id"], ["content_files.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "content_file_id",
            "source_signature",
            "target_format",
            "delivery_profile",
            name="uq_content_file_exports_signature_target_profile",
        ),
    )
    op.create_index(
        "ix_content_file_exports_content_file_id",
        "content_file_exports",
        ["content_file_id"],
        unique=False,
    )
    op.create_index(
        "ix_content_file_exports_status",
        "content_file_exports",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_content_file_exports_status", table_name="content_file_exports")
    op.drop_index("ix_content_file_exports_content_file_id", table_name="content_file_exports")
    op.drop_table("content_file_exports")
