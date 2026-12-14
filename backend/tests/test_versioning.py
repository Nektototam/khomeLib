from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.core.version import (
    VersioningError,
    bump_product_version,
    check_version_surfaces,
    compute_next_semver,
    get_product_version,
    load_version_manifest,
    render_version_report,
    reset_product_version_cache,
    sync_product_version,
)


def _write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


@pytest.fixture()
def version_repo(tmp_path: Path) -> Path:
    _write_text(
        tmp_path / "version.json",
        json.dumps(
            {
                "productVersion": "0.1.0",
                "surfaces": [
                    {
                        "id": "manifest-product-version",
                        "category": "product",
                        "syncMode": "sync",
                        "path": "version.json",
                        "format": "json",
                        "selector": "productVersion",
                        "description": "Canonical product version manifest",
                    },
                    {
                        "id": "backend-package-version",
                        "category": "product",
                        "syncMode": "sync",
                        "path": "backend/pyproject.toml",
                        "format": "toml",
                        "selector": "project.version",
                        "description": "Backend package version",
                    },
                    {
                        "id": "frontend-package-version",
                        "category": "product",
                        "syncMode": "sync",
                        "path": "frontend/package.json",
                        "format": "json",
                        "selector": "version",
                        "description": "Frontend package version",
                    },
                    {
                        "id": "frontend-gui-version",
                        "category": "product",
                        "syncMode": "validate",
                        "path": "frontend/lib/app-version.ts",
                        "format": "derived",
                        "selector": "package-json-derived",
                        "description": "GUI version derives from package version",
                    },
                    {
                        "id": "backend-runtime-version",
                        "category": "product",
                        "syncMode": "validate",
                        "path": "backend/app/main.py",
                        "format": "derived",
                        "selector": "backend-version-helper",
                        "description": "Backend runtime uses product version helper",
                    },
                    {
                        "id": "rest-api-namespace",
                        "category": "api",
                        "syncMode": "validate",
                        "path": "backend/app/core/config.py",
                        "format": "python",
                        "selector": "api_prefix",
                        "expectedPattern": "^/api/v1$",
                        "description": "REST API namespace",
                    },
                    {
                        "id": "opds-api-namespace",
                        "category": "api",
                        "syncMode": "validate",
                        "path": "backend/app/main.py",
                        "format": "python",
                        "selector": "opds_prefix",
                        "expectedPattern": "^/opds/v1$",
                        "description": "OPDS namespace",
                    },
                    {
                        "id": "parser-version-traceability",
                        "category": "parser",
                        "syncMode": "validate",
                        "path": "backend/app/models/content_file.py",
                        "format": "python",
                        "selector": "parser_version",
                        "description": "Parser version traceability",
                    },
                    {
                        "id": "ai-runtime-contract",
                        "category": "ai-runtime",
                        "syncMode": "validate",
                        "path": "backend/app/core/config.py",
                        "format": "python",
                        "selector": (
                            "semantic_embedding_provider,semantic_embedding_model,"
                            "semantic_embedding_dimensions,vector_backend"
                        ),
                        "description": "AI runtime contract",
                    },
                    {
                        "id": "infra-pinned-images",
                        "category": "infra-image",
                        "syncMode": "validate",
                        "path": "infra/docker-compose.yml",
                        "format": "yaml",
                        "selector": "image",
                        "expectedPattern": "^(?!.*:latest$).+:[^:]+$",
                        "description": "Pinned image versions",
                    },
                ],
            },
            indent=2,
        )
        + "\n",
    )
    _write_text(
        tmp_path / "backend/pyproject.toml",
        "[project]\nname = \"khomelib-backend\"\nversion = \"0.1.0\"\n",
    )
    _write_text(
        tmp_path / "frontend/package.json",
        json.dumps({"name": "khomelib-frontend", "version": "0.1.0"}, indent=2) + "\n",
    )
    _write_text(
        tmp_path / "frontend/lib/app-version.ts",
        (
            "import packageJson from '../package.json';\n\n"
            "export function getAppVersion(): string {\n"
            "  return packageJson.version;\n"
            "}\n"
        ),
    )
    _write_text(
        tmp_path / "backend/app/main.py",
        (
            "from app.core.version import get_product_version\n\n"
            "app = FastAPI(version=get_product_version())\n"
            "app.include_router(opds_router, prefix=\"/opds/v1\")\n"
        ),
    )
    _write_text(
        tmp_path / "backend/app/core/config.py",
        (
            "from pydantic import Field\n\n"
            'api_prefix: str = Field(default="/api/v1")\n'
            "semantic_embedding_provider = 'local-hash'\n"
            "semantic_embedding_model = 'local-hash-v2'\n"
            "semantic_embedding_dimensions = 64\n"
            "vector_backend = 'pgvector'\n"
        ),
    )
    _write_text(
        tmp_path / "backend/app/models/content_file.py",
        "parser_name: str | None = None\nparser_version: str | None = None\n",
    )
    _write_text(
        tmp_path / "infra/docker-compose.yml",
        (
            "services:\n"
            "  postgres:\n"
            "    image: pgvector/pgvector:pg17\n"
            "  redis:\n"
            "    image: redis:7.4-alpine\n"
        ),
    )
    return tmp_path


def test_load_version_manifest_reads_product_version_and_surfaces(
    version_repo: Path,
) -> None:
    manifest = load_version_manifest(version_repo / "version.json")

    assert manifest.product_version == "0.1.0"
    assert len(manifest.surfaces) == 10
    assert manifest.surfaces[0].id == "manifest-product-version"


def test_load_version_manifest_rejects_invalid_semver(version_repo: Path) -> None:
    manifest_path = version_repo / "version.json"
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))
    payload["productVersion"] = "not-a-version"
    manifest_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    with pytest.raises(VersioningError, match="Invalid SemVer"):
        load_version_manifest(manifest_path)


def test_sync_product_version_updates_manifest_backend_and_frontend_surfaces(
    version_repo: Path,
) -> None:
    report = sync_product_version("0.2.0", version_repo / "version.json")

    assert report.has_failures is False
    manifest_payload = json.loads(
        (version_repo / "version.json").read_text(encoding="utf-8")
    )
    frontend_package = json.loads(
        (version_repo / "frontend/package.json").read_text(encoding="utf-8")
    )
    backend_pyproject = (
        version_repo / "backend/pyproject.toml"
    ).read_text(encoding="utf-8")

    assert manifest_payload["productVersion"] == "0.2.0"
    assert 'version = "0.2.0"' in backend_pyproject
    assert frontend_package["version"] == "0.2.0"


def test_check_version_surfaces_reports_failures_for_mismatched_sync_surface(
    version_repo: Path,
) -> None:
    (version_repo / "frontend/package.json").write_text(
        json.dumps({"name": "khomelib-frontend", "version": "0.9.0"}, indent=2) + "\n",
        encoding="utf-8",
    )

    report = check_version_surfaces(version_repo / "version.json")
    result = next(
        result
        for result in report.check_results
        if result.surface_id == "frontend-package-version"
    )

    assert result.status == "fail"
    assert report.has_failures is True


def test_check_version_surfaces_reports_failures_for_unpinned_images(version_repo: Path) -> None:
    (version_repo / "infra/docker-compose.yml").write_text(
        "services:\n  bad:\n    image: redis:latest\n",
        encoding="utf-8",
    )

    report = check_version_surfaces(version_repo / "version.json")
    result = next(
        result
        for result in report.check_results
        if result.surface_id == "infra-pinned-images"
    )

    assert result.status == "fail"
    assert "latest" in result.message


def test_render_version_report_contains_sync_and_validation_sections(version_repo: Path) -> None:
    report = check_version_surfaces(version_repo / "version.json")
    rendered = render_version_report(report)

    assert "Product version: 0.1.0" in rendered
    assert "Synced product-version surfaces:" in rendered
    assert "Validation-only surfaces:" in rendered


def test_get_product_version_reads_default_manifest_after_cache_reset() -> None:
    reset_product_version_cache()
    assert get_product_version() == load_version_manifest().product_version


def test_compute_next_semver_supports_auto_and_explicit_parts() -> None:
    assert compute_next_semver("1.1.0-beta", "auto") == "1.1.0-beta.1"
    assert compute_next_semver("1.1.0-beta.1", "auto") == "1.1.0-beta.2"
    assert compute_next_semver("1.1.0", "auto") == "1.1.1"
    assert compute_next_semver("1.1.0", "prerelease") == "1.1.1-beta.1"
    assert compute_next_semver("1.1.0-beta", "patch") == "1.1.1"
    assert compute_next_semver("1.1.0-beta", "minor") == "1.2.0"
    assert compute_next_semver("1.1.0-beta", "major") == "2.0.0"


def test_bump_product_version_syncs_all_surfaces(version_repo: Path) -> None:
    manifest_path = version_repo / "version.json"
    report = bump_product_version(part="prerelease", manifest_path=manifest_path)

    assert report.has_failures is False
    assert report.product_version == "0.1.1-beta.1"
    assert json.loads((version_repo / "frontend/package.json").read_text(encoding="utf-8"))["version"] == "0.1.1-beta.1"
