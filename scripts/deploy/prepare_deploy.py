#!/usr/bin/env python3
"""Prepare, build, bundle, and push Aristotle (khomeLib) deploys from a dev host to Ubuntu."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tarfile
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

BACKEND_IMAGE = "khomelib-setup-backend:local"
FRONTEND_IMAGE = "khomelib-setup-frontend:local"
IMAGES_TAR_NAME = "khomelib-images.tar"
BUNDLE_TAR_NAME = "khomelib-deploy-bundle.tar.gz"
DEFAULT_REMOTE_DIR = "~/khomelib"
DEFAULT_PLATFORM = "linux/amd64"
FORBIDDEN_PASSWORD_CHARS = ("@", ":", "/", "#")
DEPLOY_PREFIX = "DEPLOY_"

BUNDLE_STATIC_FILES: tuple[tuple[str, str, int], ...] = (
    ("version.json", "version.json", 0o644),
    ("setup/docker-compose.yml", "setup/docker-compose.yml", 0o644),
    ("setup/Caddyfile", "setup/Caddyfile", 0o644),
    ("setup/install.html", "setup/install.html", 0o644),
    ("setup/scripts/deploy-prebuilt.sh", "setup/scripts/deploy-prebuilt.sh", 0o755),
    ("setup/scripts/postgres-dump.sh", "setup/scripts/postgres-dump.sh", 0o755),
    ("setup/scripts/postgres-restore.sh", "setup/scripts/postgres-restore.sh", 0o755),
    ("setup/scripts/set_library_path.py", "setup/scripts/set_library_path.py", 0o644),
)

TEXT_SUFFIXES = {".sh", ".yml", ".yaml", ".json", ".html", ".py", ".env", ".example"}


class DeployError(Exception):
    """User-facing deploy preparation error (never includes secret values)."""


@dataclass(frozen=True)
class ValidationResult:
    errors: list[str]
    warnings: list[str]


def get_repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _strip_quotes(raw_value: str) -> str:
    value = raw_value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
        return value[1:-1]
    return value


def parse_env_text(text: str) -> dict[str, str]:
    """Parse KEY=VALUE lines from env text, tolerating a leading UTF-8 BOM."""
    cleaned = text.lstrip("\ufeff")
    values: dict[str, str] = {}
    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, raw_val = line.split("=", 1)
        key = key.strip()
        if key:
            values[key] = _strip_quotes(raw_val)
    return values


def parse_env_file(path: Path) -> dict[str, str]:
    if not path.is_file():
        raise DeployError(
            f"Config file not found: {path}. Run `task deploy:env` and fill in values."
        )
    return parse_env_text(path.read_text(encoding="utf-8"))


def init_prod_env(repo_root: Path, env_file: Path | None = None) -> tuple[Path, bool]:
    example_path = repo_root / "setup" / ".env.prod.example"
    target_path = env_file or (repo_root / "setup" / ".env.prod")
    if target_path.exists():
        return target_path, False
    if not example_path.is_file():
        raise DeployError(f"Template not found: {example_path}")
    target_path.parent.mkdir(parents=True, exist_ok=True)
    content = example_path.read_text(encoding="utf-8").replace("\r\n", "\n")
    target_path.write_text(content, encoding="utf-8", newline="\n")
    return target_path, True


def _parse_port(env: dict[str, str], key: str, default: int, errors: list[str]) -> int | None:
    raw = env.get(key, "").strip()
    if not raw:
        return default
    try:
        port = int(raw)
    except ValueError:
        errors.append(f"{key} must be a valid integer port (1..65535).")
        return None
    if not (1 <= port <= 65535):
        errors.append(f"{key} must be between 1 and 65535.")
        return None
    return port


def validate_prod_env(env: dict[str, str]) -> ValidationResult:
    errors: list[str] = []
    warnings: list[str] = []

    password = env.get("POSTGRES_PASSWORD", "")
    if not password or password == "change-me":
        errors.append("POSTGRES_PASSWORD must be set to a real value (not 'change-me').")
    elif any(ch in password for ch in FORBIDDEN_PASSWORD_CHARS):
        errors.append(
            "POSTGRES_PASSWORD must not contain '@', ':', '/', or '#' "
            "(it is embedded in DATABASE_URL)."
        )

    library_path = env.get("KHOMELIB_LIBRARY_PATH", "").strip()
    if not library_path:
        errors.append("KHOMELIB_LIBRARY_PATH must be set to the books directory on Ubuntu.")
    elif not library_path.startswith("/") or "\\" in library_path:
        errors.append(
            "KHOMELIB_LIBRARY_PATH must be a POSIX path on the Ubuntu server (e.g. /mnt/library)."
        )

    public_host = env.get("KHOMELIB_PUBLIC_HOST", "").strip()
    if not public_host:
        errors.append("KHOMELIB_PUBLIC_HOST must be set (e.g. 192.168.1.112).")

    http_port = _parse_port(env, "SETUP_HTTP_PORT", 8080, errors)
    tunnel_port = _parse_port(env, "SETUP_TUNNEL_PORT", 8081, errors)
    if http_port is not None and tunnel_port is not None and http_port == tunnel_port:
        errors.append("SETUP_HTTP_PORT and SETUP_TUNNEL_PORT must be different ports.")

    ai_provider = (env.get("KHOMELIB_AI_CHAT_PROVIDER") or "template").strip().lower()
    if ai_provider not in {"template", "gemini", "openai_compatible"}:
        errors.append(
            "KHOMELIB_AI_CHAT_PROVIDER must be one of: template, gemini, openai_compatible."
        )
    elif ai_provider == "template":
        warnings.append(
            "KHOMELIB_AI_CHAT_PROVIDER=template: LLM chat will return deterministic "
            "placeholder replies instead of calling a real model."
        )
    elif ai_provider == "gemini" and not env.get("KHOMELIB_GEMINI_API_KEY", "").strip():
        errors.append(
            "KHOMELIB_AI_CHAT_PROVIDER=gemini, but KHOMELIB_GEMINI_API_KEY is empty."
        )
    elif (
        ai_provider == "openai_compatible"
        and not env.get("KHOMELIB_OPENAI_COMPATIBLE_BASE_URL", "").strip()
    ):
        errors.append(
            "KHOMELIB_AI_CHAT_PROVIDER=openai_compatible, but "
            "KHOMELIB_OPENAI_COMPATIBLE_BASE_URL is empty."
        )

    tts_enabled = env.get("KHOMELIB_TTS_ENABLED", "").strip().lower() in {"1", "true", "yes"}
    if tts_enabled:
        tts_key = (
            env.get("KHOMELIB_GOOGLE_TTS_API_KEY", "").strip()
            or env.get("GOOGLE_TTS_API_KEY", "").strip()
        )
        if not tts_key:
            warnings.append(
                "KHOMELIB_TTS_ENABLED=true, but neither KHOMELIB_GOOGLE_TTS_API_KEY nor "
                "GOOGLE_TTS_API_KEY is set."
            )

    return ValidationResult(errors=errors, warnings=warnings)


def render_remote_env(env_text: str) -> str:
    """Strip dev-only DEPLOY_* variables, drop UTF-8 BOM, and emit Unix LF endings."""
    cleaned = env_text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    out_lines: list[str] = []
    for line in cleaned.split("\n"):
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            key = stripped.split("=", 1)[0].strip()
            if key.startswith(DEPLOY_PREFIX):
                continue
        out_lines.append(line)
    # Collapse excess trailing blank lines to a single trailing newline.
    while out_lines and out_lines[-1] == "":
        out_lines.pop()
    return "\n".join(out_lines) + "\n"


def resolve_ssh_target(env: dict[str, str], cli_target: str | None = None) -> str:
    if cli_target and cli_target.strip():
        return cli_target.strip()
    env_target = env.get("DEPLOY_TARGET", "").strip()
    if env_target:
        return env_target
    host = env.get("DEPLOY_HOST", "").strip() or env.get("KHOMELIB_PUBLIC_HOST", "").strip()
    user = env.get("DEPLOY_USER", "").strip()
    if not user or not host:
        raise DeployError(
            "SSH target is incomplete. Set DEPLOY_USER (and DEPLOY_HOST) or DEPLOY_TARGET "
            "in setup/.env.prod, or pass TARGET=user@192.168.1.112."
        )
    return f"{user}@{host}"


def resolve_remote_dir(env: dict[str, str], cli_remote_dir: str | None = None) -> str:
    value = (
        (cli_remote_dir or "").strip()
        or env.get("DEPLOY_REMOTE_DIR", "").strip()
        or DEFAULT_REMOTE_DIR
    )
    return value.rstrip("/") or DEFAULT_REMOTE_DIR


def resolve_platform(env: dict[str, str], cli_platform: str | None = None) -> str:
    return (
        (cli_platform or "").strip()
        or env.get("DEPLOY_PLATFORM", "").strip()
        or DEFAULT_PLATFORM
    )


def compute_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


_ALEMBIC_REV_RE = re.compile(r"""^revision\s*(?::\s*str)?\s*=\s*["']([^"']+)["']""", re.MULTILINE)
_ALEMBIC_DOWN_RE = re.compile(
    r"""^down_revision\s*(?::\s*[^=]+)?\s*=\s*(.+)""",
    re.MULTILINE,
)


def read_alembic_head(repo_root: Path) -> str:
    """Return the single Alembic head revision from backend/alembic/versions, or ''."""
    versions_dir = repo_root / "backend" / "alembic" / "versions"
    if not versions_dir.is_dir():
        return ""
    revisions: set[str] = set()
    referenced: set[str] = set()
    for path in versions_dir.glob("*.py"):
        if path.name.startswith("__"):
            continue
        text = path.read_text(encoding="utf-8")
        rev_match = _ALEMBIC_REV_RE.search(text)
        if not rev_match:
            continue
        revisions.add(rev_match.group(1).strip())
        down_match = _ALEMBIC_DOWN_RE.search(text)
        if down_match:
            for quoted in re.findall(r"""["']([^"']+)["']""", down_match.group(1)):
                referenced.add(quoted.strip())
    heads = sorted(revisions - referenced)
    return heads[0] if len(heads) == 1 else ""


def read_product_version(repo_root: Path) -> str:
    version_path = repo_root / "version.json"
    if not version_path.is_file():
        return "0.0.0"
    payload = json.loads(version_path.read_text(encoding="utf-8"))
    return str(payload.get("productVersion", "0.0.0"))


def compute_build_id(repo_root: Path) -> str:
    explicit = os.environ.get("KHOMELIB_BUILD_ID", "").strip()
    if explicit:
        return explicit
    timestamp = datetime.now(UTC).strftime("%Y%m%d-%H%M")
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "--short=7", "HEAD"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=False,
        )
        sha = proc.stdout.strip() if proc.returncode == 0 else ""
    except OSError:
        sha = ""
    return f"{timestamp}-{sha}" if sha else timestamp


def detect_container_cmd(explicit: str | None = None) -> str:
    if explicit and explicit.strip():
        return explicit.strip()
    env_override = os.environ.get("CONTAINER_CMD", "").strip()
    if env_override:
        return env_override
    for candidate in ("docker", "podman", "podman.exe", "docker.exe"):
        found = shutil.which(candidate)
        if not found:
            continue
        if candidate.startswith("docker"):
            try:
                probe = subprocess.run(
                    [found, "info"],
                    capture_output=True,
                    check=False,
                    timeout=5,
                )
                if probe.returncode == 0:
                    return candidate
            except (OSError, subprocess.TimeoutExpired):
                continue
        else:
            return candidate
    raise DeployError("Neither docker nor podman was found on PATH.")


def _run_cmd(cmd: list[str], *, cwd: Path | None = None) -> None:
    print(f"==> {' '.join(cmd)}")
    result = subprocess.run(cmd, cwd=cwd, check=False)
    if result.returncode != 0:
        raise DeployError(f"Command failed (exit {result.returncode}): {cmd[0]}")


def build_images(
    repo_root: Path,
    *,
    container_cmd: str,
    platform: str,
    build_id: str,
    install_calibre: str,
) -> None:
    _run_cmd(
        [
            container_cmd,
            "build",
            "--platform",
            platform,
            "-f",
            str(repo_root / "backend" / "Dockerfile"),
            "--build-arg",
            f"INSTALL_CALIBRE={install_calibre}",
            "-t",
            BACKEND_IMAGE,
            str(repo_root / "backend"),
        ]
    )
    _run_cmd(
        [
            container_cmd,
            "build",
            "--platform",
            platform,
            "-f",
            str(repo_root / "frontend" / "Dockerfile"),
            "--build-arg",
            "NEXT_PUBLIC_API_BASE_URL=/api/v1",
            "--build-arg",
            f"KHOMELIB_BUILD_ID={build_id}",
            "-t",
            FRONTEND_IMAGE,
            str(repo_root / "frontend"),
        ]
    )


def export_images(
    *,
    container_cmd: str,
    output_tar: Path,
) -> str:
    output_tar.parent.mkdir(parents=True, exist_ok=True)
    # Podman on Windows can refuse to overwrite an existing tar file with `save -o`.
    output_tar.unlink(missing_ok=True)
    _run_cmd(
        [
            container_cmd,
            "save",
            "-o",
            str(output_tar),
            BACKEND_IMAGE,
            FRONTEND_IMAGE,
        ]
    )
    return compute_sha256(output_tar)


def _normalize_text_bytes(path: Path) -> bytes:
    raw = path.read_bytes()
    if path.suffix.lower() in TEXT_SUFFIXES or path.name in {"Caddyfile"}:
        text = raw.decode("utf-8").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
        return text.encode("utf-8")
    return raw


def _add_tar_bytes(tar: tarfile.TarFile, arcname: str, data: bytes, mode: int) -> None:
    info = tarfile.TarInfo(name=arcname)
    info.size = len(data)
    info.mode = mode
    info.mtime = int(datetime.now(UTC).timestamp())
    tar.addfile(info, io.BytesIO(data))


def create_deploy_bundle(
    repo_root: Path,
    *,
    bundle_path: Path,
    images_tar_sha256: str,
    build_id: str,
    platform: str,
    env_file: Path | None,
    include_env: bool,
) -> Path:
    bundle_path.parent.mkdir(parents=True, exist_ok=True)
    product_version = read_product_version(repo_root)

    with tarfile.open(bundle_path, mode="w:gz") as tar:
        for rel_src, arcname, mode in BUNDLE_STATIC_FILES:
            src_path = repo_root / rel_src
            if not src_path.is_file():
                raise DeployError(f"Required deploy file missing: {src_path}")
            _add_tar_bytes(tar, arcname, _normalize_text_bytes(src_path), mode)

        override_prod = repo_root / "setup" / "docker-compose.override.prod.yml"
        includes_override = override_prod.is_file()
        if includes_override:
            _add_tar_bytes(
                tar,
                "setup/docker-compose.override.yml",
                _normalize_text_bytes(override_prod),
                0o644,
            )

        includes_env = False
        if include_env and env_file is not None and env_file.is_file():
            remote_env = render_remote_env(env_file.read_text(encoding="utf-8"))
            _add_tar_bytes(tar, "setup/.env", remote_env.encode("utf-8"), 0o600)
            includes_env = True

        manifest = {
            "product_version": product_version,
            "build_id": build_id,
            "alembic_head": read_alembic_head(repo_root),
            "platform": platform,
            "created_at_utc": datetime.now(UTC).isoformat(),
            "images_tar_name": IMAGES_TAR_NAME,
            "images_tar_sha256": images_tar_sha256,
            "includes_env": includes_env,
            "includes_override": includes_override,
        }
        _add_tar_bytes(
            tar,
            "deploy-manifest.json",
            (json.dumps(manifest, indent=2) + "\n").encode("utf-8"),
            0o644,
        )

    return bundle_path


def _quote_remote_path(remote_dir: str) -> str:
    """Keep leading `~/` unquoted so POSIX remote shell expands HOME safely."""
    if remote_dir == "~":
        return "~"
    if remote_dir.startswith("~/"):
        rest = remote_dir[2:]
        return f"~/{shlex.quote(rest)}"
    return shlex.quote(remote_dir)


def push_to_server(
    *,
    target: str,
    remote_dir: str,
    bundle_path: Path,
    images_tar_path: Path,
) -> None:
    if not bundle_path.is_file():
        raise DeployError(f"Deploy bundle not found: {bundle_path}. Run `task deploy:stage` first.")
    if not images_tar_path.is_file():
        raise DeployError(
            f"Images archive not found: {images_tar_path}. Run `task deploy:stage` first."
        )

    ssh_bin = shutil.which("ssh")
    scp_bin = shutil.which("scp")
    if not ssh_bin or not scp_bin:
        raise DeployError("OpenSSH client (`ssh` and `scp`) is required on PATH.")

    quoted_dir = _quote_remote_path(remote_dir)
    prepare_cmd = (
        f"mkdir -p {quoted_dir} && "
        f"if [ -f {quoted_dir}/setup/.env ]; then "
        f"cp {quoted_dir}/setup/.env {quoted_dir}/setup/.env.bak; fi"
    )
    _run_cmd([ssh_bin, target, prepare_cmd])

    _run_cmd([scp_bin, str(bundle_path), str(images_tar_path), f"{target}:{remote_dir}/"])

    unpack_cmd = (
        f"tar -xzf {quoted_dir}/{BUNDLE_TAR_NAME} -C {quoted_dir} && "
        f"rm -f {quoted_dir}/{BUNDLE_TAR_NAME} && "
        f"chmod +x {quoted_dir}/setup/scripts/*.sh && "
        f"(test -f {quoted_dir}/setup/.env && chmod 600 {quoted_dir}/setup/.env || true)"
    )
    _run_cmd([ssh_bin, target, unpack_cmd])

    print()
    print("Deploy artifacts uploaded to Ubuntu.")
    print("Run this final command on the server:")
    print(
        f'  ssh -t {target} "cd {remote_dir} && '
        f'sh setup/scripts/deploy-prebuilt.sh ./{IMAGES_TAR_NAME}"'
    )


def _print_validation(result: ValidationResult) -> None:
    for warning in result.warnings:
        print(f"WARNING: {warning}", file=sys.stderr)
    if result.errors:
        print("Validation failed for setup/.env.prod:", file=sys.stderr)
        for error in result.errors:
            print(f"  - {error}", file=sys.stderr)
        raise DeployError("Fix the errors above in setup/.env.prod and try again.")


def _stage_artifacts(
    repo_root: Path,
    *,
    env_file: Path,
    env: dict[str, str],
    platform: str,
    container_cmd: str | None,
    skip_build: bool,
    include_env: bool,
) -> tuple[Path, Path, str]:
    runtime_dir = repo_root / "data" / "runtime"
    images_tar = runtime_dir / IMAGES_TAR_NAME
    bundle_tar = runtime_dir / BUNDLE_TAR_NAME
    build_id = compute_build_id(repo_root)
    install_calibre = env.get("INSTALL_CALIBRE", "0").strip() or "0"

    if not skip_build:
        resolved_container = detect_container_cmd(container_cmd)
        build_images(
            repo_root,
            container_cmd=resolved_container,
            platform=platform,
            build_id=build_id,
            install_calibre=install_calibre,
        )
        images_sha = export_images(container_cmd=resolved_container, output_tar=images_tar)
    else:
        if not images_tar.is_file():
            raise DeployError(
                f"--skip-build requires an existing archive at {images_tar}."
            )
        images_sha = compute_sha256(images_tar)

    create_deploy_bundle(
        repo_root,
        bundle_path=bundle_tar,
        images_tar_sha256=images_sha,
        build_id=build_id,
        platform=platform,
        env_file=env_file,
        include_env=include_env,
    )
    print(f"Staged bundle: {bundle_tar}")
    print(f"Staged images: {images_tar} (sha256={images_sha[:12]}...)")
    return bundle_tar, images_tar, build_id


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Prepare, build, bundle, and push Aristotle deploys to Ubuntu."
    )
    parser.add_argument(
        "--env-file",
        type=Path,
        default=None,
        help="Path to prod env file (default: setup/.env.prod).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("init-env", help="Create setup/.env.prod from template if missing.")
    sub.add_parser("check", help="Validate setup/.env.prod without printing secrets.")

    build_p = sub.add_parser("build", help="Build linux/amd64 images on the dev host.")
    build_p.add_argument("--platform", default=None)
    build_p.add_argument("--container-cmd", default=None)

    stage_p = sub.add_parser("stage", help="Validate, build, export, and create deploy bundle.")
    stage_p.add_argument("--platform", default=None)
    stage_p.add_argument("--container-cmd", default=None)
    stage_p.add_argument("--skip-build", action="store_true")
    stage_p.add_argument("--no-env", action="store_true")

    push_p = sub.add_parser("push", help="Upload staged bundle and images to Ubuntu.")
    push_p.add_argument("--target", default=None)
    push_p.add_argument("--remote-dir", default=None)

    prep_p = sub.add_parser(
        "prepare",
        help="Full dev-host pipeline: validate, build, export, bundle, and push to Ubuntu.",
    )
    prep_p.add_argument("--platform", default=None)
    prep_p.add_argument("--container-cmd", default=None)
    prep_p.add_argument("--target", default=None)
    prep_p.add_argument("--remote-dir", default=None)
    prep_p.add_argument("--skip-build", action="store_true")
    prep_p.add_argument("--skip-push", action="store_true")
    prep_p.add_argument("--no-env", action="store_true")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    repo_root = get_repo_root()
    env_file = args.env_file or (repo_root / "setup" / ".env.prod")

    try:
        if args.command == "init-env":
            created_path, created = init_prod_env(repo_root, env_file)
            if created:
                print(f"Created {created_path}. Fill in DEPLOY_USER, POSTGRES_PASSWORD, and keys.")
            else:
                print(f"{created_path} already exists (unchanged).")
            return 0

        if args.command == "check":
            env = parse_env_file(env_file)
            _print_validation(validate_prod_env(env))
            print(f"{env_file} is valid.")
            return 0

        if args.command == "build":
            env = parse_env_file(env_file) if env_file.is_file() else {}
            platform = resolve_platform(env, args.platform)
            container_cmd = detect_container_cmd(args.container_cmd)
            build_id = compute_build_id(repo_root)
            install_calibre = env.get("INSTALL_CALIBRE", "0").strip() or "0"
            build_images(
                repo_root,
                container_cmd=container_cmd,
                platform=platform,
                build_id=build_id,
                install_calibre=install_calibre,
            )
            print(f"Built {BACKEND_IMAGE} and {FRONTEND_IMAGE} ({platform}, build={build_id}).")
            return 0

        if args.command == "stage":
            env = parse_env_file(env_file)
            _print_validation(validate_prod_env(env))
            _stage_artifacts(
                repo_root,
                env_file=env_file,
                env=env,
                platform=resolve_platform(env, args.platform),
                container_cmd=args.container_cmd,
                skip_build=args.skip_build,
                include_env=not args.no_env,
            )
            return 0

        if args.command == "push":
            env = parse_env_file(env_file)
            target = resolve_ssh_target(env, args.target)
            remote_dir = resolve_remote_dir(env, args.remote_dir)
            runtime_dir = repo_root / "data" / "runtime"
            push_to_server(
                target=target,
                remote_dir=remote_dir,
                bundle_path=runtime_dir / BUNDLE_TAR_NAME,
                images_tar_path=runtime_dir / IMAGES_TAR_NAME,
            )
            return 0

        if args.command == "prepare":
            env = parse_env_file(env_file)
            _print_validation(validate_prod_env(env))
            target = None if args.skip_push else resolve_ssh_target(env, args.target)
            remote_dir = resolve_remote_dir(env, args.remote_dir)
            bundle_tar, images_tar, _ = _stage_artifacts(
                repo_root,
                env_file=env_file,
                env=env,
                platform=resolve_platform(env, args.platform),
                container_cmd=args.container_cmd,
                skip_build=args.skip_build,
                include_env=not args.no_env,
            )
            if not args.skip_push and target is not None:
                push_to_server(
                    target=target,
                    remote_dir=remote_dir,
                    bundle_path=bundle_tar,
                    images_tar_path=images_tar,
                )
            return 0
    except DeployError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
