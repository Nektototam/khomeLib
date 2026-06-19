"""CLI to run Stage 3 selective precompute for a user's conversational canon.

Example:
    uv run python -m app.conversational_precompute --user-id <uuid>
    uv run python -m app.conversational_precompute --all-users --max-books 20
"""

from __future__ import annotations

import argparse
import logging
from uuid import UUID

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db import SessionLocal
from app.models.user_account import UserAccount
from app.services.conversational.precompute import precompute_user_canon

logger = logging.getLogger(__name__)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Precompute conversation caches and topic clusters for user canons."
    )
    parser.add_argument(
        "--user-id",
        type=UUID,
        default=None,
        help="Target user UUID.",
    )
    parser.add_argument(
        "--all-users",
        action="store_true",
        help="Run precompute for all users.",
    )
    parser.add_argument(
        "--max-books",
        type=int,
        default=20,
        help="Maximum canon books per user.",
    )
    parser.add_argument(
        "--similarity-threshold",
        type=float,
        default=0.72,
        help="Cosine similarity threshold for topic clustering.",
    )
    return parser


def run_for_user(user_id: UUID, max_books: int, similarity_threshold: float) -> None:
    with SessionLocal() as db:
        result = precompute_user_canon(
            db,
            user_id,
            max_books=max_books,
            similarity_threshold=similarity_threshold,
        )
        print(result.to_dict())


def run_for_all_users(max_books: int, similarity_threshold: float) -> None:
    with SessionLocal() as db:
        users = db.query(UserAccount).all()
        for user in users:
            logger.info("Precomputing canon for user %s", user.id)
            try:
                result = precompute_user_canon(
                    db,
                    user.id,
                    max_books=max_books,
                    similarity_threshold=similarity_threshold,
                )
                print(result.to_dict())
            except Exception:
                logger.exception("precompute failed for user %s", user.id)


def main() -> int:
    configure_logging("worker")
    args = build_parser().parse_args()
    get_settings()  # ensure settings are loaded

    if args.user_id:
        run_for_user(args.user_id, args.max_books, args.similarity_threshold)
        return 0

    if args.all_users:
        run_for_all_users(args.max_books, args.similarity_threshold)
        return 0

    build_parser().print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
