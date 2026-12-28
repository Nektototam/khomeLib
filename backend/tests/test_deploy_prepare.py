from __future__ import annotations

import importlib.util
import json
import sys
import tarfile
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT_PATH = REPO_ROOT / "scripts" / "deploy" / "prepare_deploy.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("prepare_deploy", SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules["prepare_deploy"] = module
    spec.loader.exec_module(module)
    return module


prepare_deploy = _load_module()


def _make_fake_repo(tmp_path: Path) -> Path:
    (tmp_path / "setup" / "scripts").mkdir(parents=True)
    (tmp_path / "version.json").write_text(
        json.dumps({"productVersion": "1.3.0"}) + "\n", encoding="utf-8"
    )
    (tmp_path / "setup" / ".env.prod.example").write_text(
        "DEPLOY_HOST=192.168.1.112\nDEPLOY_USER=\nPOSTGRES_PASSWORD=change-me\n",
        encoding="utf-8",
    )
    (tmp_path / "setup" / "docker-compose.yml").write_text("services:\n  caddy:\n", encoding="utf-8")
    (tmp_path / "setup" / "Caddyfile").write_text(":8080 {\n}\n", encoding="utf-8")
    (tmp_path / "setup" / "install.html").write_text("<html></html>\n", encoding="utf-8")
    # Simulate CRLF on Windows checkouts for shell scripts.
    (tmp_path / "setup" / "scripts" / "deploy-prebuilt.sh").write_bytes(
        b"#!/bin/sh\r\necho ok\r\n"
    )
    (tmp_path / "setup" / "scripts" / "postgres-dump.sh").write_bytes(b"#!/bin/sh\r\n")
    (tmp_path / "setup" / "scripts" / "postgres-restore.sh").write_bytes(b"#!/bin/sh\r\n")
    (tmp_path / "setup" / "scripts" / "set_library_path.py").write_text("print('ok')\n", encoding="utf-8")
    return tmp_path


def test_init_prod_env_does_not_overwrite_existing(tmp_path: Path) -> None:
    repo = _make_fake_repo(tmp_path)
    target, created = prepare_deploy.init_prod_env(repo)
    assert created is True
    assert target.read_text(encoding="utf-8").startswith("DEPLOY_HOST=")

    target.write_text("POSTGRES_PASSWORD=custom\n", encoding="utf-8")
    target2, created2 = prepare_deploy.init_prod_env(repo)
    assert created2 is False
    assert target2.read_text(encoding="utf-8") == "POSTGRES_PASSWORD=custom\n"


def test_validate_prod_env_rules_and_no_secret_leak() -> None:
    bad_secret = "s3cr3t@value#123"
    result = prepare_deploy.validate_prod_env(
        {
            "POSTGRES_PASSWORD": bad_secret,
            "KHOMELIB_LIBRARY_PATH": r"D:\books",
            "KHOMELIB_PUBLIC_HOST": "",
            "SETUP_HTTP_PORT": "8080",
            "SETUP_TUNNEL_PORT": "8080",
            "KHOMELIB_TTS_ENABLED": "true",
        }
    )
    assert len(result.errors) == 4
    joined = " ".join(result.errors + result.warnings)
    assert bad_secret not in joined
    assert len(result.warnings) == 2

    ok = prepare_deploy.validate_prod_env(
        {
            "POSTGRES_PASSWORD": "strong-password-123",
            "KHOMELIB_LIBRARY_PATH": "/mnt/nas/books",
            "KHOMELIB_PUBLIC_HOST": "192.168.1.112",
            "SETUP_HTTP_PORT": "8080",
            "SETUP_TUNNEL_PORT": "8081",
            "KHOMELIB_AI_CHAT_PROVIDER": "gemini",
            "KHOMELIB_GEMINI_API_KEY": "fake-gemini-key",
        }
    )
    assert ok.errors == []
    assert ok.warnings == []


def test_validate_prod_env_ai_provider_checks_and_no_secret_leak() -> None:
    base = {
        "POSTGRES_PASSWORD": "strong-password-123",
        "KHOMELIB_LIBRARY_PATH": "/mnt/nas/books",
        "KHOMELIB_PUBLIC_HOST": "192.168.1.112",
        "SETUP_HTTP_PORT": "8080",
        "SETUP_TUNNEL_PORT": "8081",
    }

    template_res = prepare_deploy.validate_prod_env(
        {**base, "KHOMELIB_AI_CHAT_PROVIDER": "template"}
    )
    assert template_res.errors == []
    assert len(template_res.warnings) == 1
    assert "template" in template_res.warnings[0]

    gemini_missing_key = prepare_deploy.validate_prod_env(
        {**base, "KHOMELIB_AI_CHAT_PROVIDER": "gemini", "KHOMELIB_GEMINI_API_KEY": "   "}
    )
    assert any("KHOMELIB_GEMINI_API_KEY" in err for err in gemini_missing_key.errors)

    openai_missing_url = prepare_deploy.validate_prod_env(
        {**base, "KHOMELIB_AI_CHAT_PROVIDER": "openai_compatible"}
    )
    assert any(
        "KHOMELIB_OPENAI_COMPATIBLE_BASE_URL" in err
        for err in openai_missing_url.errors
    )

    bogus_secret = "super-secret-gemini-value"
    invalid_provider = prepare_deploy.validate_prod_env(
        {
            **base,
            "KHOMELIB_AI_CHAT_PROVIDER": "bogus",
            "KHOMELIB_GEMINI_API_KEY": bogus_secret,
        }
    )
    assert any("KHOMELIB_AI_CHAT_PROVIDER" in err for err in invalid_provider.errors)
    assert bogus_secret not in " ".join(invalid_provider.errors + invalid_provider.warnings)


def test_render_remote_env_strips_deploy_vars_bom_and_crlf() -> None:
    raw = (
        "\ufeffDEPLOY_HOST=192.168.1.112\r\n"
        "DEPLOY_USER=ubuntu\r\n"
        "DEPLOY_TARGET=my-nas\r\n"
        "DEPLOY_REMOTE_DIR=~/khomelib\r\n"
        "DEPLOY_PLATFORM=linux/amd64\r\n"
        "POSTGRES_PASSWORD=goodpass\r\n"
        "KHOMELIB_LIBRARY_PATH=/mnt/books\r\n"
    )
    rendered = prepare_deploy.render_remote_env(raw)
    assert "\ufeff" not in rendered
    assert "\r" not in rendered
    assert "DEPLOY_" not in rendered
    assert rendered == "POSTGRES_PASSWORD=goodpass\nKHOMELIB_LIBRARY_PATH=/mnt/books\n"


def test_resolve_ssh_target_precedence() -> None:
    env = {
        "DEPLOY_HOST": "192.168.1.112",
        "DEPLOY_USER": "ubuntu",
        "DEPLOY_TARGET": "alias-server",
    }
    assert prepare_deploy.resolve_ssh_target(env, "cli@host") == "cli@host"
    assert prepare_deploy.resolve_ssh_target(env, None) == "alias-server"
    assert prepare_deploy.resolve_ssh_target({"DEPLOY_HOST": "192.168.1.112", "DEPLOY_USER": "ubuntu"}) == "ubuntu@192.168.1.112"

    with pytest.raises(prepare_deploy.DeployError):
        prepare_deploy.resolve_ssh_target({"DEPLOY_HOST": "192.168.1.112"})


def test_create_deploy_bundle_normalizes_lf_modes_env_and_override(tmp_path: Path) -> None:
    repo = _make_fake_repo(tmp_path)
    env_file = repo / "setup" / ".env.prod"
    env_file.write_text(
        "\ufeffDEPLOY_USER=ubuntu\r\nPOSTGRES_PASSWORD=goodpass\r\n",
        encoding="utf-8",
    )
    (repo / "setup" / "docker-compose.override.prod.yml").write_text(
        "services:\r\n  backend:\r\n    user: \"1000:1000\"\r\n",
        encoding="utf-8",
    )
    bundle_path = repo / "data" / "runtime" / "khomelib-deploy-bundle.tar.gz"
    prepare_deploy.create_deploy_bundle(
        repo,
        bundle_path=bundle_path,
        images_tar_sha256="abc123",
        build_id="20261226-1520-deadbee",
        platform="linux/amd64",
        env_file=env_file,
        include_env=True,
    )

    with tarfile.open(bundle_path, mode="r:gz") as tar:
        members = {m.name: m for m in tar.getmembers()}
        assert "setup/.env" in members
        assert members["setup/.env"].mode == 0o600
        env_bytes = tar.extractfile("setup/.env").read()
        assert b"DEPLOY_USER" not in env_bytes
        assert b"\r" not in env_bytes

        sh_info = members["setup/scripts/deploy-prebuilt.sh"]
        assert sh_info.mode == 0o755
        sh_bytes = tar.extractfile("setup/scripts/deploy-prebuilt.sh").read()
        assert b"\r" not in sh_bytes

        assert "setup/docker-compose.override.yml" in members
        override_bytes = tar.extractfile("setup/docker-compose.override.yml").read()
        assert b"\r" not in override_bytes

        manifest = json.loads(tar.extractfile("deploy-manifest.json").read().decode("utf-8"))
        assert manifest["product_version"] == "1.3.0"
        assert manifest["build_id"] == "20261226-1520-deadbee"
        assert "alembic_head" in manifest
        assert manifest["images_tar_sha256"] == "abc123"
        assert manifest["includes_env"] is True
        assert manifest["includes_override"] is True

    # Verify --no-env omits setup/.env.
    bundle_no_env = repo / "data" / "runtime" / "no-env.tar.gz"
    prepare_deploy.create_deploy_bundle(
        repo,
        bundle_path=bundle_no_env,
        images_tar_sha256="abc123",
        build_id="b",
        platform="linux/amd64",
        env_file=env_file,
        include_env=False,
    )
    with tarfile.open(bundle_no_env, mode="r:gz") as tar:
        assert "setup/.env" not in tar.getnames()


def test_read_alembic_head_matches_repo_and_linear_chain(tmp_path: Path) -> None:
    assert prepare_deploy.read_alembic_head(REPO_ROOT) == "20261226_0026"

    versions_dir = tmp_path / "backend" / "alembic" / "versions"
    versions_dir.mkdir(parents=True)
    (versions_dir / "0001_init.py").write_text(
        'revision = "0001"\ndown_revision = None\n',
        encoding="utf-8",
    )
    (versions_dir / "0002_next.py").write_text(
        'revision = "0002"\ndown_revision = "0001"\n',
        encoding="utf-8",
    )
    assert prepare_deploy.read_alembic_head(tmp_path) == "0002"


def test_deploy_prebuilt_script_retags_localhost_and_checks_build_id() -> None:
    script_path = REPO_ROOT / "setup" / "scripts" / "deploy-prebuilt.sh"
    raw = script_path.read_bytes()
    assert b"\r" not in raw
    text = raw.decode("utf-8")
    assert 'docker tag "localhost/$img" "$img"' in text
    assert 'EXPECTED_BUILD_ID' in text
    assert 'does not match deploy-manifest.json' in text
    assert 'SELECT version_num FROM alembic_version LIMIT 1' in text
    assert 'EXPECTED_ALEMBIC_HEAD' in text
    assert 'no pending migrations); skipping backup.' in text
    assert '--backup|--force-backup' in text
