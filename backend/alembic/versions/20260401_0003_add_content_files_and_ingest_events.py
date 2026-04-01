"""add content files and ingest events

Revision ID: 20260401_0003
Revises: 20260401_0002
Create Date: 2026-04-01 15:00:00
"""
from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision = "20260401_0003"
down_revision = "20260401_0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "content_files",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("content_item_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_root_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("relative_path", sa.Text(), nullable=False),
        sa.Column("absolute_path_cache", sa.Text(), nullable=True),
        sa.Column("file_name", sa.Text(), nullable=False),
        sa.Column("extension", sa.Text(), nullable=True),
        sa.Column("media_format", sa.Text(), nullable=True),
        sa.Column("mime_type", sa.Text(), nullable=True),
        sa.Column("file_size_bytes", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column(
            "file_mtime",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("file_ctime", sa.DateTime(timezone=True), nullable=True),
        sa.Column("hash_sha256", sa.Text(), nullable=True),
        sa.Column("content_signature", sa.Text(), nullable=True),
        sa.Column("parser_name", sa.Text(), nullable=True),
        sa.Column("parser_version", sa.Text(), nullable=True),
        sa.Column("extract_status", sa.Text(), server_default="pending", nullable=False),
        sa.Column("is_available", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("is_primary", sa.Boolean(), server_default="false", nullable=False),
        sa.Column(
            "discovered_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("indexed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "raw_metadata_json",
            sa.JSON(),
            server_default=sa.text("'{}'::json"),
            nullable=False,
        ),
        sa.Column("parse_error", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "extract_status IN ('pending', 'indexed', 'partial', 'error', 'unsupported')",
            name="ck_content_files_extract_status",
        ),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["storage_root_id"], ["storage_roots.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "storage_root_id",
            "relative_path",
            name="uq_content_files_storage_root_relative_path",
        ),
    )
    op.create_index("ix_content_files_content_item_id", "content_files", ["content_item_id"])
    op.create_index("ix_content_files_hash_sha256", "content_files", ["hash_sha256"])
    op.create_index("ix_content_files_is_available", "content_files", ["is_available"])
    op.create_index("ix_content_files_is_primary", "content_files", ["is_primary"])
    op.create_index("ix_content_files_media_format", "content_files", ["media_format"])

    op.create_table(
        "ingest_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("content_file_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="queued", nullable=False),
        sa.Column(
            "payload_json",
            sa.JSON(),
            server_default=sa.text("'{}'::json"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'partial', 'error')",
            name="ck_ingest_events_status",
        ),
        sa.ForeignKeyConstraint(["content_file_id"], ["content_files.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ingest_events_content_file_id", "ingest_events", ["content_file_id"])
    op.create_index("ix_ingest_events_created_at", "ingest_events", ["created_at"])
    op.create_index("ix_ingest_events_status", "ingest_events", ["status"])


def downgrade() -> None:
    op.drop_index("ix_ingest_events_status", table_name="ingest_events")
    op.drop_index("ix_ingest_events_created_at", table_name="ingest_events")
    op.drop_index("ix_ingest_events_content_file_id", table_name="ingest_events")
    op.drop_table("ingest_events")
    op.drop_index("ix_content_files_media_format", table_name="content_files")
    op.drop_index("ix_content_files_is_primary", table_name="content_files")
    op.drop_index("ix_content_files_is_available", table_name="content_files")
    op.drop_index("ix_content_files_hash_sha256", table_name="content_files")
    op.drop_index("ix_content_files_content_item_id", table_name="content_files")
    op.drop_table("content_files")
