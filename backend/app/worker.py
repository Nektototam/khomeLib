from __future__ import annotations

import argparse
import logging
from dataclasses import dataclass

from app.core.logging import configure_logging
from app.services import scan_worker


@dataclass(frozen=True)
class WorkerRunOptions:
    once: bool
    max_jobs: int | None
    poll_timeout: int | None
    exit_on_idle: bool
    batch: bool


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run khomeLib background worker")
    parser.add_argument(
        "--once",
        action="store_true",
        help="Process at most one queued scan job and exit.",
    )
    parser.add_argument(
        "--max-jobs",
        type=int,
        default=None,
        help="Process at most N queued jobs before exiting.",
    )
    parser.add_argument(
        "--poll-timeout",
        type=int,
        default=None,
        help="Redis blocking pop timeout in seconds.",
    )
    parser.add_argument(
        "--idle-exit",
        action="store_true",
        help="Exit after the first idle poll timeout instead of running as a daemon.",
    )
    parser.add_argument(
        "--batch",
        action="store_true",
        help=(
            "Drain queued scan/embedding work and exit after the queues go idle. "
            "If --poll-timeout is omitted, batch mode uses 1 second for a faster exit."
        ),
    )
    return parser


def resolve_worker_run_options(args: argparse.Namespace) -> WorkerRunOptions:
    batch_mode = bool(args.batch)
    poll_timeout = args.poll_timeout
    if batch_mode and poll_timeout is None:
        poll_timeout = 1

    return WorkerRunOptions(
        once=args.once,
        max_jobs=args.max_jobs,
        poll_timeout=poll_timeout,
        exit_on_idle=args.idle_exit or batch_mode,
        batch=batch_mode,
    )


def main() -> int:
    configure_logging("worker")
    logger = logging.getLogger(__name__)
    args = build_parser().parse_args()
    run_options = resolve_worker_run_options(args)
    logger.info(
        "Worker starting (once=%s, max_jobs=%s, poll_timeout=%s, idle_exit=%s, batch=%s)",
        run_options.once,
        run_options.max_jobs,
        run_options.poll_timeout,
        run_options.exit_on_idle,
        run_options.batch,
    )
    try:
        processed_jobs = scan_worker.run_worker_loop(
            once=run_options.once,
            max_jobs=run_options.max_jobs,
            poll_timeout=run_options.poll_timeout,
            exit_on_idle=run_options.exit_on_idle,
        )
    except Exception:
        logger.exception("Worker crashed")
        raise

    logger.info("Worker finished after processing %s queue payload(s)", processed_jobs)
    print(f"Processed {processed_jobs} queue payload(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
