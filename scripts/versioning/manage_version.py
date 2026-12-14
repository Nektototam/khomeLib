from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.version import (  # noqa: E402
    VersioningError,
    bump_product_version,
    check_version_surfaces,
    render_version_report,
    sync_product_version,
)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Manage Aristotle product version surfaces")
    subparsers = parser.add_subparsers(dest="command", required=True)

    subparsers.add_parser("show", help="Show the current product version and declared surfaces")
    subparsers.add_parser("check", help="Validate synced and validation-only version surfaces")

    set_parser = subparsers.add_parser("set", help="Set the next product version")
    set_parser.add_argument("--version", required=True, help="Target product version (SemVer)")

    bump_parser = subparsers.add_parser("bump", help="Bump the product version")
    bump_parser.add_argument(
        "--part",
        default="auto",
        choices=["auto", "prerelease", "patch", "minor", "major"],
        help="Version component to bump (default: auto)",
    )

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    try:
        if args.command == "show":
            report = check_version_surfaces()
            print(render_version_report(report))
            return 0

        if args.command == "check":
            report = check_version_surfaces()
            print(render_version_report(report))
            return 1 if report.has_failures else 0

        if args.command == "set":
            report = sync_product_version(args.version)
            print(render_version_report(report))
            return 1 if report.has_failures else 0

        if args.command == "bump":
            report = bump_product_version(part=args.part)
            print(render_version_report(report))
            return 1 if report.has_failures else 0
    except VersioningError as exc:
        parser.exit(status=1, message=f"Versioning error: {exc}\n")

    parser.exit(status=2, message="Unknown command\n")


if __name__ == "__main__":
    raise SystemExit(main())
