"""Lightweight transaction helpers and policy notes for service orchestration.

Policy introduced by spec 016:
- orchestration-level service functions may define commit/rollback boundaries;
- lower-level mutation helpers should prefer `flush()` and return control to the
  orchestrator instead of committing implicitly;
- `commit_and_refresh()` is intentionally tiny so callers can make transaction
  boundaries obvious without introducing a heavy unit-of-work abstraction.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session


def commit_and_refresh(session: Session, *instances: Any) -> None:
    """Commit the current transaction and refresh the provided ORM instances."""

    session.commit()
    for instance in instances:
        session.refresh(instance)


__all__ = ["commit_and_refresh"]
