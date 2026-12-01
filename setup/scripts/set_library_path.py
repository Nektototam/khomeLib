"""Point a copied storage root at the library mount inside the container."""

from __future__ import annotations

import os
import sys
from uuid import UUID

from sqlalchemy import text

from app.db import SessionLocal


def _normalize_id(value: object) -> str:
    text_value = str(value).strip()
    try:
        return str(UUID(text_value))
    except ValueError:
        return text_value


def main() -> None:
    path = os.environ.get("SETUP_LIBRARY_PATH", "").strip()
    target_id = os.environ.get("SETUP_STORAGE_ROOT_ID", "").strip()
    if not path:
        raise SystemExit("SETUP_LIBRARY_PATH is empty. Example: /library")
    if "\\" in path or (len(path) > 1 and path[1] == ":"):
        raise SystemExit(
            "PATH is the directory inside the container. The usual value is /library."
        )

    with SessionLocal() as session:
        rows = session.execute(
            text("SELECT id, root_path FROM storage_roots ORDER BY root_path")
        ).all()
        if not rows:
            raise SystemExit(
                "storage_roots is empty. Register the library in the admin UI; "
                "its container path is /library."
            )

        if target_id:
            normalized_target_id = _normalize_id(target_id)
            target_row = next(
                (row for row in rows if _normalize_id(row.id) == normalized_target_id),
                None,
            )
            if target_row is None:
                print("Available storage roots:", file=sys.stderr)
                for row in rows:
                    print(f"  {_normalize_id(row.id)}  {row.root_path}", file=sys.stderr)
                raise SystemExit(f"Storage root id '{target_id}' was not found.")
        elif len(rows) == 1:
            target_row = rows[0]
        else:
            print(f"Found {len(rows)} storage roots:", file=sys.stderr)
            for row in rows:
                print(f"  {_normalize_id(row.id)}  {row.root_path}", file=sys.stderr)
            raise SystemExit(
                "storage_roots.root_path must be unique across roots. "
                "Re-run with ID=<storage_root_id> to update a single root."
            )

        duplicate_row = next(
            (
                row
                for row in rows
                if row.root_path == path and _normalize_id(row.id) != _normalize_id(target_row.id)
            ),
            None,
        )
        if duplicate_row is not None:
            raise SystemExit(
                f"Another storage root ({_normalize_id(duplicate_row.id)}) already uses root_path '{path}'."
            )

        session.execute(
            text("UPDATE storage_roots SET root_path = :path WHERE id = :id"),
            {"path": path, "id": target_row.id},
        )
        session.commit()

    print(f"{_normalize_id(target_row.id)}: {target_row.root_path} -> {path}")


if __name__ == "__main__":
    main()
