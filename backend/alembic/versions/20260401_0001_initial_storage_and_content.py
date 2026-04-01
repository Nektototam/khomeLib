"""initial storage roots and content items

Revision ID: 20260401_0001
Revises: 
Create Date: 2026-04-01 12:00:00
"""
from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision = "20260401_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "storage_roots",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("source_type", sa.Text(), nullable=False),
        sa.Column("root_path", sa.Text(), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("scan_mode", sa.Text(), server_default="scheduled", nullable=False),
        sa.Column("trust_level", sa.Text(), server_default="normal", nullable=False),
        sa.Column("priority", sa.Integer(), server_default="100", nullable=False),
        sa.Column("path_case_sensitive", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("last_scan_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "source_type IN ('nas', 'local', 'external', 'documents')",
            name="ck_storage_roots_source_type",
        ),
        sa.CheckConstraint(
            "scan_mode IN ('scheduled', 'manual', 'watch')",
            name="ck_storage_roots_scan_mode",
        ),
        sa.CheckConstraint(
            "trust_level IN ('low', 'normal', 'high')",
            name="ck_storage_roots_trust_level",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("root_path", name="uq_storage_roots_root_path"),
    )
    op.create_index("ix_storage_roots_is_enabled", "storage_roots", ["is_enabled"])
    op.create_index("ix_storage_roots_source_type", "storage_roots", ["source_type"])

    op.create_table(
        "content_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_root_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("title_sort", sa.Text(), nullable=True),
        sa.Column("normalized_title", sa.Text(), nullable=True),
        sa.Column("language", sa.Text(), nullable=True),
        sa.Column("publication_year", sa.Integer(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("annotation", sa.Text(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("canonical_file_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("cover_asset_path", sa.Text(), nullable=True),
        sa.Column("has_text", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("has_cover", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("ingest_status", sa.Text(), server_default="pending", nullable=False),
        sa.Column("metadata_quality", sa.Text(), server_default="raw", nullable=False),
        sa.Column("dedupe_key", sa.Text(), nullable=True),
        sa.Column("source_confidence", sa.Numeric(5, 2), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), server_default="false", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "content_type IN ('book', 'document')",
            name="ck_content_items_content_type",
        ),
        sa.CheckConstraint(
            "ingest_status IN ('pending', 'indexed', 'partial', 'error')",
            name="ck_content_items_ingest_status",
        ),
        sa.CheckConstraint(
            "metadata_quality IN ('raw', 'normalized', 'verified')",
            name="ck_content_items_metadata_quality",
        ),
        sa.ForeignKeyConstraint(["storage_root_id"], ["storage_roots.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_content_items_content_type", "content_items", ["content_type"])
    op.create_index("ix_content_items_normalized_title", "content_items", ["normalized_title"])
    op.create_index("ix_content_items_language", "content_items", ["language"])
    op.create_index("ix_content_items_publication_year", "content_items", ["publication_year"])
    op.create_index("ix_content_items_ingest_status", "content_items", ["ingest_status"])


def downgrade() -> None:
    op.drop_index("ix_content_items_ingest_status", table_name="content_items")
    op.drop_index("ix_content_items_publication_year", table_name="content_items")
    op.drop_index("ix_content_items_language", table_name="content_items")
    op.drop_index("ix_content_items_normalized_title", table_name="content_items")
    op.drop_index("ix_content_items_content_type", table_name="content_items")
    op.drop_table("content_items")
    op.drop_index("ix_storage_roots_source_type", table_name="storage_roots")
    op.drop_index("ix_storage_roots_is_enabled", table_name="storage_roots")
    op.drop_table("storage_roots")
