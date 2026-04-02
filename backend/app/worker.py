from __future__ import annotations

import argparse

from app.services import scan_worker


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
    return parser


def main() -> int:
    args = build_parser().parse_args()
    processed_jobs = scan_worker.run_worker_loop(
        once=args.once,
        max_jobs=args.max_jobs,
        poll_timeout=args.poll_timeout,
        exit_on_idle=args.idle_exit,
    )
    print(f"Processed {processed_jobs} scan job(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
