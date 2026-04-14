from __future__ import annotations

import argparse
import sys
from pathlib import Path

from app.core.logging import configure_logging
from app.services import db_backups


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Manage Aristotle database dump and restore"
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    dump_parser = subparsers.add_parser(
        "dump",
        help="Create a dump of the configured database",
    )
    dump_parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help=(
            "Output dump file path. Defaults to the runtime backup directory."
        ),
    )
    dump_parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite the output file if it already exists.",
    )

    restore_parser = subparsers.add_parser(
        "restore",
        help="Restore the configured database from a dump file",
    )
    restore_parser.add_argument(
        "input_path",
        type=Path,
        help="Path to the dump file created earlier.",
    )
    restore_parser.add_argument(
        "--force",
        action="store_true",
        help=(
            "Acknowledge that the restore will overwrite current database "
            "data."
        ),
    )
    return parser


def main() -> int:
    configure_logging("backend")
    args = build_parser().parse_args()

    try:
        if args.command == "dump":
            result = db_backups.dump_database(
                output_path=args.output,
                overwrite=args.overwrite,
            )
            print(
                f"Created {result.backend} database dump: "
                f"{result.output_path}"
            )
            return 0

        if args.command == "restore":
            result = db_backups.restore_database(
                args.input_path,
                force=args.force,
            )
            print(
                f"Restored {result.backend} database from: "
                f"{result.input_path}"
            )
            return 0
    except (
        db_backups.DatabaseBackupError,
        db_backups.DatabaseRestoreError,
        db_backups.DatabaseSafetyError,
        db_backups.UnsupportedDatabaseBackendError,
    ) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    print(f"Error: unsupported command '{args.command}'", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
