# ruff: noqa: I001

"""add pgvector embedding column

Replaces the JSON embedding_json column on chunk_embeddings with a native
VECTOR(64) column backed by the pgvector extension.

Down-revision path restores embedding_json from the vector data so the
previous release can still run against this schema.

Revision ID: 20260404_0007
Revises: 20260403_0006
Create Date: 2026-04-04 00:00:00
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSON


revision = "20260404_0007"
down_revision = "20260403_0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Enable pgvector extension (idempotent)
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    # Fail fast if legacy rows still contain empty embedding payloads.
    # PostgreSQL JSON does not support equality operators directly, so we
    # cast to jsonb for the guard check.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM chunk_embeddings
                WHERE embedding_json IS NOT NULL
                  AND embedding_json::jsonb = '[]'::jsonb
            ) THEN
                RAISE EXCEPTION
                    'chunk_embeddings contains empty embedding_json rows; '
                    'delete them before applying revision 20260404_0007';
            END IF;
        END
        $$;
        """
    )

    # Add nullable column first to allow data migration
    op.add_column(
        "chunk_embeddings",
        sa.Column("embedding", sa.Text(), nullable=True),
    )

    # Copy data: cast JSON array to text then to vector
    # Guard: skip rows where embedding_json is empty array (they stay NULL
    # and will cause the NOT NULL constraint below to abort — operator must
    # DELETE those rows before running this migration on existing data).
    op.execute(
        """
        UPDATE chunk_embeddings
        SET embedding = embedding_json::text::vector
        WHERE embedding_json IS NOT NULL
        """
    )

    # Use raw DDL to change the type to vector(64) — SQLAlchemy column type
    # alteration does not know about pgvector, so we do it via raw SQL.
    op.execute(
        "ALTER TABLE chunk_embeddings ALTER COLUMN embedding "
        "TYPE vector(64) USING embedding::vector(64)"
    )

    # Enforce NOT NULL (will fail if any row still has NULL, i.e. had empty embedding_json)
    op.execute(
        "ALTER TABLE chunk_embeddings ALTER COLUMN embedding SET NOT NULL"
    )

    # Drop the old JSON column
    op.drop_column("chunk_embeddings", "embedding_json")

    # HNSW index for cosine distance queries
    op.execute(
        "CREATE INDEX ix_chunk_embeddings_embedding_hnsw "
        "ON chunk_embeddings USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    # Drop the HNSW index
    op.execute("DROP INDEX IF EXISTS ix_chunk_embeddings_embedding_hnsw")

    # Re-add embedding_json column
    op.add_column(
        "chunk_embeddings",
        sa.Column(
            "embedding_json",
            JSON(),
            server_default=sa.text("'[]'::json"),
            nullable=True,
        ),
    )

    # Copy data back: vector → text → json
    op.execute(
        """
        UPDATE chunk_embeddings
        SET embedding_json = (embedding::text)::json
        """
    )

    op.execute(
        "ALTER TABLE chunk_embeddings ALTER COLUMN embedding_json SET NOT NULL"
    )

    # Drop the vector column
    op.drop_column("chunk_embeddings", "embedding")
