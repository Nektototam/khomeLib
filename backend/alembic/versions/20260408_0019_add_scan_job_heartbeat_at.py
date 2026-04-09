"""add scan job heartbeat timestamp

Revision ID: 20260408_0019
Revises: 20260408_0018
Create Date: 2026-04-08 11:20:00
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "20260408_0019"
down_revision = "20260408_0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "scan_jobs",
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("scan_jobs", "heartbeat_at")