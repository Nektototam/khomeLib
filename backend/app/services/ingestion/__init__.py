"""Incremental ingestion package with legacy-module compatibility.

Spec 016 introduces `app.services.ingestion` as a package so ingestion helpers
can be split into focused submodules over time. During the transition the legacy
implementation still lives in the sibling file `app/services/ingestion.py`.

This package loads that legacy module under a private name and re-exports its
public symbols so existing imports keep working while new submodules are added
alongside it.
"""

from __future__ import annotations

import sys
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path


def _load_legacy_module():
	legacy_module_path = Path(__file__).resolve().parents[1] / "ingestion.py"
	spec = spec_from_file_location(
		"app.services._legacy_ingestion",
		legacy_module_path,
	)
	if spec is None or spec.loader is None:
		raise ImportError(f"Unable to load legacy ingestion module from {legacy_module_path}")

	module = module_from_spec(spec)
	sys.modules[spec.name] = module
	spec.loader.exec_module(module)
	return module


_legacy = _load_legacy_module()

for _name in dir(_legacy):
	if _name.startswith("_"):
		continue
	globals()[_name] = getattr(_legacy, _name)

__all__ = [name for name in dir(_legacy) if not name.startswith("_")]

# Phase 1: dataclass models are now canonical in _models submodule.
# Re-export them directly so callers can import without going through legacy shim.
import zipfile  # for legacy test monkeypatch surface (ingestion.zipfile)  # noqa: E402, F401

from app.services.ingestion._models import (  # noqa: E402, F401
	DiscoveredFile,
	ExtractedMetadata,
	ExtractedText,
	IncrementalArchiveSkipResult,
)
from app.services.ingestion.archive import (  # noqa: E402, F401
	extract_text_on_demand,
	resolve_content_file_archive_reference,
)
from app.services.ingestion.extractors import (  # noqa: E402, F401  # noqa: E402, F401
	METADATA_SUMMARY_MAX_CHARS,
	SEARCHABLE_METADATA_TEXT_MAX_CHARS,
	parse_fb2_tree,
)
from app.services.ingestion.progress import (  # noqa: E402, F401
	persist_scan_job_progress,
)
from app.services.ingestion.scan import (  # noqa: E402, F401
	run_basic_scan,
)
