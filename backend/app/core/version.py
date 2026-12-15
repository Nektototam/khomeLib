from __future__ import annotations

import importlib.metadata
import json
import re
import tomllib
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

SEMVER_PATTERN = re.compile(
    r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$"
)
REPO_ROOT = Path(__file__).resolve().parents[3]
VERSION_MANIFEST_PATH = REPO_ROOT / "version.json"


class VersioningError(ValueError):
    """Raised when the version manifest or version workflow is inconsistent."""


@dataclass(frozen=True)
class VersionSurfaceDescriptor:
    id: str
    category: Literal["product", "api", "database", "parser", "ai-runtime", "infra-image"]
    sync_mode: Literal["sync", "validate"]
    path: str
    format: Literal["json", "toml", "python", "yaml", "text", "derived"]
    description: str
    selector: str | None = None
    expected_pattern: str | None = None

    @property
    def relative_path(self) -> Path:
        return Path(self.path)


@dataclass(frozen=True)
class VersionManifest:
    product_version: str
    surfaces: tuple[VersionSurfaceDescriptor, ...]
    manifest_path: Path
    repo_root: Path


@dataclass(frozen=True)
class VersionSyncResult:
    surface_id: str
    previous_value: str | None
    new_value: str | None
    status: Literal["updated", "unchanged", "skipped", "failed"]
    message: str | None = None


@dataclass(frozen=True)
class VersionCheckResult:
    surface_id: str
    sync_mode: Literal["sync", "validate"]
    expected_value: str | None
    observed_value: str | None
    status: Literal["pass", "warn", "fail"]
    message: str


@dataclass(frozen=True)
class ReleaseVersionReport:
    product_version: str
    sync_results: tuple[VersionSyncResult, ...]
    check_results: tuple[VersionCheckResult, ...]

    @property
    def has_failures(self) -> bool:
        return any(result.status == "failed" for result in self.sync_results) or any(
            result.status == "fail" for result in self.check_results
        )


def _ensure_semver(version: str) -> str:
    normalized = version.strip()
    if not SEMVER_PATTERN.fullmatch(normalized):
        raise VersioningError(f"Invalid SemVer value: {version!r}")
    return normalized


def _fallback_product_version() -> str:
    pyproject_path = Path(__file__).resolve().parents[2] / "pyproject.toml"
    if pyproject_path.exists():
        try:
            with pyproject_path.open("rb") as file_obj:
                payload = tomllib.load(file_obj)
            raw_version = payload.get("project", {}).get("version")
            if isinstance(raw_version, str) and raw_version.strip():
                return _ensure_semver(raw_version)
        except (OSError, tomllib.TOMLDecodeError, VersioningError):
            pass

    try:
        pkg_version = importlib.metadata.version("khomelib-backend").strip()
        if SEMVER_PATTERN.fullmatch(pkg_version):
            return pkg_version
        return pkg_version
    except importlib.metadata.PackageNotFoundError as exc:
        raise VersioningError(
            "Unable to determine product version from manifest or package."
        ) from exc


@lru_cache(maxsize=1)
def _get_cached_product_version() -> str:
    try:
        return load_version_manifest().product_version
    except VersioningError:
        return _fallback_product_version()


def reset_product_version_cache() -> None:
    _get_cached_product_version.cache_clear()


def get_product_version(manifest_path: Path | None = None) -> str:
    if manifest_path is None:
        return _get_cached_product_version()
    return load_version_manifest(manifest_path).product_version


def _manifest_path(manifest_path: Path | None = None) -> Path:
    return (manifest_path or VERSION_MANIFEST_PATH).resolve()


def _read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def _get_selector_value(data: dict[str, Any], selector: str) -> Any:
    value: Any = data
    for part in selector.split("."):
        if not isinstance(value, dict) or part not in value:
            raise VersioningError(f"Missing selector {selector!r}")
        value = value[part]
    return value


def _set_selector_value(data: dict[str, Any], selector: str, target_value: Any) -> None:
    current: dict[str, Any] = data
    parts = selector.split(".")
    for part in parts[:-1]:
        nested = current.get(part)
        if not isinstance(nested, dict):
            raise VersioningError(f"Selector {selector!r} is not writable")
        current = nested
    current[parts[-1]] = target_value


def _replace_project_version_in_toml(path: Path, version: str) -> str:
    text = path.read_text(encoding="utf-8")
    pattern = re.compile(r'(?ms)(^\[project\].*?^version\s*=\s*")([^"]+)(")')
    updated, count = pattern.subn(rf'\g<1>{version}\g<3>', text, count=1)
    if count != 1:
        raise VersioningError(f"Could not locate [project].version in {path}")
    path.write_text(updated, encoding="utf-8")
    return text


def load_version_manifest(manifest_path: Path | None = None) -> VersionManifest:
    resolved_manifest_path = _manifest_path(manifest_path)
    if not resolved_manifest_path.exists():
        raise VersioningError(f"Version manifest not found: {resolved_manifest_path}")

    raw_manifest = _read_json(resolved_manifest_path)
    product_version = _ensure_semver(str(raw_manifest.get("productVersion", "")))
    raw_surfaces = raw_manifest.get("surfaces")
    if not isinstance(raw_surfaces, list) or not raw_surfaces:
        raise VersioningError("version.json must contain a non-empty surfaces array")

    surface_ids: set[str] = set()
    surfaces: list[VersionSurfaceDescriptor] = []
    for raw_surface in raw_surfaces:
        if not isinstance(raw_surface, dict):
            raise VersioningError("Every version surface descriptor must be an object")
        surface = VersionSurfaceDescriptor(
            id=str(raw_surface["id"]),
            category=raw_surface["category"],
            sync_mode=raw_surface["syncMode"],
            path=str(raw_surface["path"]),
            format=raw_surface["format"],
            selector=raw_surface.get("selector"),
            expected_pattern=raw_surface.get("expectedPattern"),
            description=str(raw_surface["description"]),
        )
        if surface.id in surface_ids:
            raise VersioningError(f"Duplicate version surface id: {surface.id}")
        surface_ids.add(surface.id)
        if surface.sync_mode == "sync" and surface.category != "product":
            raise VersioningError(
                f"Surface {surface.id} uses syncMode=sync but category is {surface.category!r}"
            )
        surfaces.append(surface)

    if not any(surface.sync_mode == "sync" for surface in surfaces):
        raise VersioningError("At least one sync surface is required")

    repo_root = resolved_manifest_path.parent
    return VersionManifest(
        product_version=product_version,
        surfaces=tuple(surfaces),
        manifest_path=resolved_manifest_path,
        repo_root=repo_root,
    )


def _manifest_to_payload(manifest: VersionManifest) -> dict[str, Any]:
    return {
        "productVersion": manifest.product_version,
        "surfaces": [
            {
                "id": surface.id,
                "category": surface.category,
                "syncMode": surface.sync_mode,
                "path": surface.path,
                "format": surface.format,
                **({"selector": surface.selector} if surface.selector is not None else {}),
                **(
                    {"expectedPattern": surface.expected_pattern}
                    if surface.expected_pattern is not None
                    else {}
                ),
                "description": surface.description,
            }
            for surface in manifest.surfaces
        ],
    }


def _write_manifest(manifest: VersionManifest) -> None:
    _write_json(manifest.manifest_path, _manifest_to_payload(manifest))
    reset_product_version_cache()


def _read_surface_observed_value(
    surface: VersionSurfaceDescriptor,
    manifest: VersionManifest,
) -> str | None:
    path = manifest.repo_root / surface.relative_path

    if surface.id == "manifest-product-version":
        return manifest.product_version

    if surface.format == "json":
        if surface.selector is None:
            raise VersioningError(f"Surface {surface.id} requires a selector")
        value = _get_selector_value(_read_json(path), surface.selector)
        return str(value)

    if surface.format == "toml":
        if surface.selector is None:
            raise VersioningError(f"Surface {surface.id} requires a selector")
        with path.open("rb") as file_obj:
            payload = tomllib.load(file_obj)
        return str(_get_selector_value(payload, surface.selector))

    if surface.id == "frontend-gui-version":
        frontend_package_json = manifest.repo_root / "frontend/package.json"
        package_version = str(
            _get_selector_value(_read_json(frontend_package_json), "version")
        )
        source = path.read_text(encoding="utf-8")
        derives_from_package = (
            "import packageJson from '../package.json';" in source
            and "NEXT_PUBLIC_APP_VERSION" not in source
        )
        return package_version if derives_from_package else None

    if surface.id == "backend-runtime-version":
        source = path.read_text(encoding="utf-8")
        return manifest.product_version if "version=get_product_version()" in source else None

    if surface.id == "rest-api-namespace":
        source = path.read_text(encoding="utf-8")
        match = re.search(
            r'api_prefix:\s*str\s*=\s*Field\([^\)]*default="([^"]+)"',
            source,
            re.S,
        )
        return match.group(1) if match else None

    if surface.id == "opds-api-namespace":
        source = path.read_text(encoding="utf-8")
        match = re.search(r'include_router\(opds_router,\s*prefix="([^"]+)"', source)
        return match.group(1) if match else None

    if surface.id == "alembic-head":
        from alembic.config import Config
        from alembic.script import ScriptDirectory

        config = Config(str(path))
        config.set_main_option("script_location", str(path.parent / "alembic"))
        heads = ScriptDirectory.from_config(config).get_heads()
        return ", ".join(sorted(heads)) if heads else None

    if surface.id == "parser-version-traceability":
        source = path.read_text(encoding="utf-8")
        if "parser_name" in source and "parser_version" in source:
            return "parser_name, parser_version"
        return None

    if surface.id == "ai-runtime-contract":
        source = path.read_text(encoding="utf-8")
        required_tokens = [
            token.strip()
            for token in (surface.selector or "").split(",")
            if token.strip()
        ]
        if all(token in source for token in required_tokens):
            return ", ".join(required_tokens)
        return None

    if surface.id == "infra-pinned-images":
        source = path.read_text(encoding="utf-8")
        image_refs = re.findall(r'^\s*image:\s*([^\s]+)\s*$', source, re.MULTILINE)
        setup_compose = manifest.repo_root / "setup/docker-compose.yml"
        if setup_compose.exists() and setup_compose != path:
            setup_source = setup_compose.read_text(encoding="utf-8")
            for image_ref in re.findall(r'^\s*image:\s*([^\s]+)\s*$', setup_source, re.MULTILINE):
                # Local build images built in compose without external registry tag use :local
                if image_ref not in image_refs:
                    image_refs.append(image_ref)
        return ", ".join(image_refs) if image_refs else None

    if surface.format in {"python", "text", "yaml", "derived"}:
        return path.read_text(encoding="utf-8")

    raise VersioningError(f"Unsupported surface format for {surface.id}: {surface.format}")


def _check_surface(
    surface: VersionSurfaceDescriptor,
    manifest: VersionManifest,
) -> VersionCheckResult:
    observed = _read_surface_observed_value(surface, manifest)

    if surface.sync_mode == "sync":
        status: Literal["pass", "fail"] = "pass" if observed == manifest.product_version else "fail"
        return VersionCheckResult(
            surface_id=surface.id,
            sync_mode=surface.sync_mode,
            expected_value=manifest.product_version,
            observed_value=observed,
            status=status,
            message=(
                "Surface is synchronized with the product version"
                if status == "pass"
                else "Surface does not match the canonical product version"
            ),
        )

    if surface.id == "frontend-gui-version":
        status = "pass" if observed == manifest.product_version else "fail"
        return VersionCheckResult(
            surface_id=surface.id,
            sync_mode=surface.sync_mode,
            expected_value=manifest.product_version,
            observed_value=observed,
            status=status,
            message=(
                "GUI-visible version derives from the synced frontend package version"
                if status == "pass"
                else (
                    "GUI-visible version is no longer derived "
                    "from the synced frontend package version"
                )
            ),
        )

    if surface.id == "backend-runtime-version":
        status = "pass" if observed == manifest.product_version else "fail"
        return VersionCheckResult(
            surface_id=surface.id,
            sync_mode=surface.sync_mode,
            expected_value=manifest.product_version,
            observed_value=observed,
            status=status,
            message=(
                "Backend runtime version derives from the canonical product version"
                if status == "pass"
                else "Backend runtime version is not wired to the canonical product version helper"
            ),
        )

    if surface.id == "alembic-head":
        heads = [head.strip() for head in (observed or "").split(",") if head.strip()]
        status = "pass" if len(heads) == 1 else "fail"
        return VersionCheckResult(
            surface_id=surface.id,
            sync_mode=surface.sync_mode,
            expected_value="single alembic head revision",
            observed_value=observed,
            status=status,
            message=(
                "Alembic has a single unambiguous head revision"
                if status == "pass"
                else "Alembic history has missing or diverging head revisions"
            ),
        )

    if surface.id == "infra-pinned-images":
        image_refs = [entry.strip() for entry in (observed or "").split(",") if entry.strip()]
        invalid_images = [
            image_ref
            for image_ref in image_refs
            if ":" not in image_ref or image_ref.endswith(":latest")
        ]
        status = "pass" if image_refs and not invalid_images else "fail"
        return VersionCheckResult(
            surface_id=surface.id,
            sync_mode=surface.sync_mode,
            expected_value="pinned image tags (no latest)",
            observed_value=observed,
            status=status,
            message=(
                "All runtime images use pinned tags"
                if status == "pass"
                else (
                    "Invalid image tag policy for: "
                    f"{', '.join(invalid_images) if invalid_images else 'no images found'}"
                )
            ),
        )

    if surface.expected_pattern is not None:
        matches_pattern = (
            observed is not None
            and re.fullmatch(surface.expected_pattern, observed) is not None
        )
        status = "pass" if matches_pattern else "fail"
        return VersionCheckResult(
            surface_id=surface.id,
            sync_mode=surface.sync_mode,
            expected_value=surface.expected_pattern,
            observed_value=observed,
            status=status,
            message=(
                "Observed value matches the required version policy"
                if status == "pass"
                else "Observed value does not match the required version policy"
            ),
        )

    status = "pass" if observed else "fail"
    return VersionCheckResult(
        surface_id=surface.id,
        sync_mode=surface.sync_mode,
        expected_value=None,
        observed_value=observed,
        status=status,
        message=(
            "Surface is present and readable"
            if status == "pass"
            else "Surface is missing or unreadable"
        ),
    )


def check_version_surfaces(manifest_path: Path | None = None) -> ReleaseVersionReport:
    manifest = load_version_manifest(manifest_path)
    check_results = tuple(_check_surface(surface, manifest) for surface in manifest.surfaces)
    return ReleaseVersionReport(
        product_version=manifest.product_version,
        sync_results=tuple(),
        check_results=check_results,
    )


def sync_product_version(version: str, manifest_path: Path | None = None) -> ReleaseVersionReport:
    next_version = _ensure_semver(version)
    manifest = load_version_manifest(manifest_path)
    sync_results: list[VersionSyncResult] = []

    previous_manifest_version = manifest.product_version
    updated_manifest = VersionManifest(
        product_version=next_version,
        surfaces=manifest.surfaces,
        manifest_path=manifest.manifest_path,
        repo_root=manifest.repo_root,
    )
    _write_manifest(updated_manifest)
    sync_results.append(
        VersionSyncResult(
            surface_id="manifest-product-version",
            previous_value=previous_manifest_version,
            new_value=next_version,
            status="updated" if previous_manifest_version != next_version else "unchanged",
            message="Canonical product version updated in version.json",
        )
    )

    for surface in updated_manifest.surfaces:
        if surface.sync_mode != "sync" or surface.id == "manifest-product-version":
            continue

        path = updated_manifest.repo_root / surface.relative_path
        previous_value = _read_surface_observed_value(surface, updated_manifest)
        try:
            if surface.format == "json":
                if surface.selector is None:
                    raise VersioningError(f"Surface {surface.id} requires a selector")
                payload = _read_json(path)
                _set_selector_value(payload, surface.selector, next_version)
                _write_json(path, payload)
            elif surface.format == "toml":
                _replace_project_version_in_toml(path, next_version)
            else:
                raise VersioningError(
                    f"Automatic sync is not supported for format {surface.format!r}"
                )
            status: Literal["updated", "unchanged"] = (
                "updated" if previous_value != next_version else "unchanged"
            )
            sync_results.append(
                VersionSyncResult(
                    surface_id=surface.id,
                    previous_value=previous_value,
                    new_value=next_version,
                    status=status,
                    message="Product-version surface synchronized",
                )
            )
        except Exception as exc:  # pragma: no cover - defensive reporting path
            sync_results.append(
                VersionSyncResult(
                    surface_id=surface.id,
                    previous_value=previous_value,
                    new_value=next_version,
                    status="failed",
                    message=str(exc),
                )
            )

    report = check_version_surfaces(updated_manifest.manifest_path)
    return ReleaseVersionReport(
        product_version=report.product_version,
        sync_results=tuple(sync_results),
        check_results=report.check_results,
    )


def compute_next_semver(
    current_version: str,
    part: Literal["auto", "prerelease", "patch", "minor", "major"] = "auto",
) -> str:
    normalized = _ensure_semver(current_version)
    base_and_pre = normalized.split("+", 1)[0]
    if "-" in base_and_pre:
        core_str, prerelease = base_and_pre.split("-", 1)
    else:
        core_str, prerelease = base_and_pre, None

    major, minor, patch = (int(segment) for segment in core_str.split("."))
    effective_part = (
        ("prerelease" if prerelease is not None else "patch") if part == "auto" else part
    )

    if effective_part == "major":
        return f"{major + 1}.0.0"
    if effective_part == "minor":
        return f"{major}.{minor + 1}.0"
    if effective_part == "patch":
        return f"{major}.{minor}.{patch + 1}"
    if effective_part == "prerelease":
        if prerelease is None:
            return f"{major}.{minor}.{patch + 1}-beta.1"
        segments = prerelease.split(".")
        if segments[-1].isdigit():
            segments[-1] = str(int(segments[-1]) + 1)
        else:
            segments.append("1")
        return f"{major}.{minor}.{patch}-{'.'.join(segments)}"

    raise VersioningError(f"Unsupported bump part: {part!r}")


def bump_product_version(
    part: Literal["auto", "prerelease", "patch", "minor", "major"] = "auto",
    manifest_path: Path | None = None,
) -> ReleaseVersionReport:
    manifest = load_version_manifest(manifest_path)
    next_version = compute_next_semver(manifest.product_version, part=part)
    return sync_product_version(next_version, manifest_path=manifest.manifest_path)


def render_version_report(report: ReleaseVersionReport) -> str:
    lines: list[str] = [f"Product version: {report.product_version}", ""]

    if report.sync_results:
        lines.append("Sync results:")
        for result in report.sync_results:
            transition = (
                f"{result.previous_value!s} -> {result.new_value!s}"
            )
            lines.append(
                f"- [{result.status.upper()}] {result.surface_id}: {transition}"
                + (f" ({result.message})" if result.message else "")
            )
        lines.append("")

    lines.append("Synced product-version surfaces:")
    for result in report.check_results:
        if result.sync_mode != "sync":
            continue
        details = (
            f"observed={result.observed_value!s}; "
            f"expected={result.expected_value!s}"
        )
        lines.append(
            f"- [{result.status.upper()}] {result.surface_id}: {details} — {result.message}"
        )

    lines.append("")
    lines.append("Validation-only surfaces:")
    for result in report.check_results:
        if result.sync_mode != "validate":
            continue
        expected_fragment = (
            f"; expected={result.expected_value!s}" if result.expected_value is not None else ""
        )
        details = (
            f"observed={result.observed_value!s}{expected_fragment}"
        )
        lines.append(
            f"- [{result.status.upper()}] {result.surface_id}: {details} — {result.message}"
        )

    lines.append("")
    lines.append(f"Overall status: {'FAIL' if report.has_failures else 'PASS'}")
    return "\n".join(lines)
