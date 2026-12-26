"""Add TTS usage log and playback state tables."""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "20261226_0026"
down_revision = "20260418_0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tts_usage_log",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("month_key", sa.Text(), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("voice_id", sa.Text(), nullable=False),
        sa.Column("content_item_id", sa.Uuid(), nullable=True),
        sa.Column("chapter_idx", sa.Integer(), nullable=False),
        sa.Column("chars_count", sa.Integer(), nullable=False),
        sa.Column("audio_seconds", sa.Float(), server_default="0", nullable=False),
        sa.Column(
            "estimated_cost_usd",
            sa.Numeric(precision=10, scale=6),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["content_item_id"],
            ["content_items.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_tts_usage_log_month_key", "tts_usage_log", ["month_key"], unique=False)
    op.create_index(
        "ix_tts_usage_log_content_item_id",
        "tts_usage_log",
        ["content_item_id"],
        unique=False,
    )

    op.create_table(
        "tts_playback_state",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content_item_id", sa.Uuid(), nullable=False),
        sa.Column(
            "provider",
            sa.Text(),
            server_default="google_chirp3_hd",
            nullable=False,
        ),
        sa.Column("voice_id", sa.Text(), nullable=True),
        sa.Column("playback_rate", sa.Float(), server_default="1.0", nullable=False),
        sa.Column("chapter_idx", sa.Integer(), server_default="0", nullable=False),
        sa.Column("position_ms", sa.Integer(), server_default="0", nullable=False),
        sa.Column("paragraph_idx", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["content_item_id"], ["content_items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["user_accounts.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id",
            "content_item_id",
            name="uq_tts_playback_state_user_content_item",
        ),
    )
    op.create_index("ix_tts_playback_state_user_id", "tts_playback_state", ["user_id"], unique=False)
    op.create_index(
        "ix_tts_playback_state_content_item_id",
        "tts_playback_state",
        ["content_item_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_tts_playback_state_content_item_id", table_name="tts_playback_state")
    op.drop_index("ix_tts_playback_state_user_id", table_name="tts_playback_state")
    op.drop_table("tts_playback_state")
    op.drop_index("ix_tts_usage_log_content_item_id", table_name="tts_usage_log")
    op.drop_index("ix_tts_usage_log_month_key", table_name="tts_usage_log")
    op.drop_table("tts_usage_log")
