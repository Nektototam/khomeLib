"""add scan jobs

Revision ID: 20260401_0002
Revises: 20260401_0001
Create Date: 2026-04-01 13:30:00
"""
from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision = "20260401_0002"
down_revision = "20260401_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "scan_jobs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_root_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("job_type", sa.Text(), server_default="scan", nullable=False),
        sa.Column("mode", sa.Text(), server_default="incremental", nullable=False),
        sa.Column("status", sa.Text(), server_default="queued", nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "stats",
            sa.JSON(),
            server_default=sa.text("'{}'::json"),
            nullable=False,
        ),
        sa.CheckConstraint("job_type IN ('scan')", name="ck_scan_jobs_job_type"),
        sa.CheckConstraint(
            "mode IN ('full', 'incremental')",
            name="ck_scan_jobs_mode",
        ),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'error')",
            name="ck_scan_jobs_status",
        ),
        sa.ForeignKeyConstraint(["storage_root_id"], ["storage_roots.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scan_jobs_status", "scan_jobs", ["status"])
    op.create_index("ix_scan_jobs_started_at", "scan_jobs", ["started_at"])
    op.create_index("ix_scan_jobs_storage_root_id", "scan_jobs", ["storage_root_id"])


def downgrade() -> None:
    op.drop_index("ix_scan_jobs_storage_root_id", table_name="scan_jobs")
    op.drop_index("ix_scan_jobs_started_at", table_name="scan_jobs")
    op.drop_index("ix_scan_jobs_status", table_name="scan_jobs")
    op.drop_table("scan_jobs")
