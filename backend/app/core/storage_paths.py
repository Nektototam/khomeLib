"""Filesystem path helpers for storage roots."""

from __future__ import annotations

import re
from pathlib import Path

# Four backslashes: the JSON/Python spelling of a UNC prefix.
_OVERESCAPED_UNC_PREFIX = "\\\\\\\\"
_OVERESCAPED_DRIVE_PATH = re.compile(r"^[A-Za-z]:\\\\")


def normalize_storage_root_path(value: str) -> str:
    """Undo JSON/Python extra escaping on Windows paths.

    Operators sometimes paste ``\\\\server\\share`` (source-code spelling)
    instead of the real UNC ``\\server\\share``. pathlib then treats the extra
    slashes as a relative path, and scan finishes without reading any files.
    """
    path = value.strip()
    if path.startswith(_OVERESCAPED_UNC_PREFIX) or _OVERESCAPED_DRIVE_PATH.match(path):
        return path.replace("\\\\", "\\")
    return path


def storage_root_fs_path(value: str) -> Path:
    return Path(normalize_storage_root_path(value))
