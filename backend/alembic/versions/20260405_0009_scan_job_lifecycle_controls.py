# ruff: noqa: I001

"""add scan job lifecycle controls

Revision ID: 20260405_0009
Revises: 20260404_0007
Create Date: 2026-04-05 00:00:00
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op


revision = "20260405_0009"
down_revision = "20260404_0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "scan_jobs",
        sa.Column(
            "request_payload_json",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'{}'::json"),
        ),
    )
    op.add_column("scan_jobs", sa.Column("checkpoint_json", sa.JSON(), nullable=True))
    op.add_column("scan_jobs", sa.Column("control_request_json", sa.JSON(), nullable=True))
    op.add_column(
        "scan_jobs",
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.drop_constraint("ck_scan_jobs_status", "scan_jobs", type_="check")
    op.create_check_constraint(
        "ck_scan_jobs_status",
        "scan_jobs",
        "status IN ('queued', 'running', 'paused', 'cancelled', 'completed', 'error')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_scan_jobs_status", "scan_jobs", type_="check")
    op.create_check_constraint(
        "ck_scan_jobs_status",
        "scan_jobs",
        "status IN ('queued', 'running', 'completed', 'error')",
    )

    op.drop_column("scan_jobs", "archived_at")
    op.drop_column("scan_jobs", "control_request_json")
    op.drop_column("scan_jobs", "checkpoint_json")
    op.drop_column("scan_jobs", "request_payload_json")