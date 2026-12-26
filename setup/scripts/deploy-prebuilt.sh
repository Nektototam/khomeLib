#!/bin/sh
# Deploy or update Aristotle (khomeLib) on a target Linux host from prebuilt
# Docker/Podman images — no git or go-task required on the target host.
#
# Usage:
#   sh setup/scripts/deploy-prebuilt.sh [path/to/khomelib-images.tar]
#   sh setup/scripts/deploy-prebuilt.sh --no-load
#   sh setup/scripts/deploy-prebuilt.sh --keep-tar --skip-backup ~/khomelib-images.tar

set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DEPLOY_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)
cd "$DEPLOY_ROOT"

TAR_FILE=""
NO_LOAD=0
KEEP_TAR=0
SKIP_BACKUP=0
FORCE_BACKUP=0

usage() {
  cat <<'EOF'
Usage: sh setup/scripts/deploy-prebuilt.sh [options] [images.tar]

Options:
  --no-load      Skip `docker/podman load` (use already loaded images)
  --keep-tar     Do not delete the tar archive after loading
  --skip-backup  Always skip pre-upgrade PostgreSQL dump
  --backup       Force pre-upgrade PostgreSQL dump even if no migrations are pending
  -h, --help     Show this help

If images.tar is omitted and --no-load is not set, the script checks
"$HOME/khomelib-images.tar" and "./khomelib-images.tar".
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --no-load) NO_LOAD=1 ;;
    --keep-tar) KEEP_TAR=1 ;;
    --skip-backup) SKIP_BACKUP=1 ;;
    --backup|--force-backup) FORCE_BACKUP=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
    *)
      if [ -n "$TAR_FILE" ]; then
        echo "Unexpected extra argument: $1" >&2
        usage >&2
        exit 2
      fi
      TAR_FILE="$1"
      ;;
  esac
  shift
done

# 1. Detect container runtime and compose command.
if [ -n "${CONTAINER_CMD:-}" ]; then
  CONTAINER="$CONTAINER_CMD"
elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  CONTAINER="docker"
elif command -v podman >/dev/null 2>&1; then
  CONTAINER="podman"
else
  echo "Error: neither docker nor podman is available." >&2
  exit 1
fi

if [ -n "${COMPOSE_CMD:-}" ]; then
  COMPOSE_BIN="$COMPOSE_CMD"
elif [ "$CONTAINER" = "docker" ] && docker compose version >/dev/null 2>&1; then
  COMPOSE_BIN="docker compose"
elif [ "$CONTAINER" = "podman" ] && podman compose version >/dev/null 2>&1; then
  COMPOSE_BIN="podman compose"
else
  echo "Error: neither 'docker compose' nor 'podman compose' is available." >&2
  exit 1
fi

# 2. Validate setup/.env and read SETUP_HTTP_PORT.
if [ ! -f setup/.env ]; then
  echo "Error: $DEPLOY_ROOT/setup/.env not found." >&2
  echo "Create setup/.env with POSTGRES_PASSWORD, KHOMELIB_LIBRARY_PATH, and KHOMELIB_PUBLIC_HOST." >&2
  exit 1
fi

read_env_var() {
  var_name="$1"
  value=""
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      "${var_name}="*) value=${line#"${var_name}="} ;;
    esac
  done < setup/.env
  cr=$(printf '\r')
  value=${value%"$cr"}
  value=${value#\"}
  value=${value%\"}
  value=${value#\'}
  value=${value%\'}
  printf '%s' "$value"
}

POSTGRES_PASSWORD=$(read_env_var POSTGRES_PASSWORD)
POSTGRES_USER=$(read_env_var POSTGRES_USER)
[ -n "$POSTGRES_USER" ] || POSTGRES_USER="khomelib"
POSTGRES_DB=$(read_env_var POSTGRES_DB)
[ -n "$POSTGRES_DB" ] || POSTGRES_DB="khomelib"
LIBRARY_PATH=$(read_env_var KHOMELIB_LIBRARY_PATH)
SETUP_HTTP_PORT=$(read_env_var SETUP_HTTP_PORT)
[ -n "$SETUP_HTTP_PORT" ] || SETUP_HTTP_PORT="8080"
SETUP_TUNNEL_PORT=$(read_env_var SETUP_TUNNEL_PORT)
[ -n "$SETUP_TUNNEL_PORT" ] || SETUP_TUNNEL_PORT="8081"

if [ -z "$POSTGRES_PASSWORD" ] || [ "$POSTGRES_PASSWORD" = "change-me" ]; then
  echo "Error: POSTGRES_PASSWORD in setup/.env must be set to a value other than change-me." >&2
  exit 1
fi

if [ -z "$LIBRARY_PATH" ] || [ ! -d "$LIBRARY_PATH" ]; then
  echo "Error: KHOMELIB_LIBRARY_PATH ('$LIBRARY_PATH') does not exist on this host." >&2
  exit 1
fi

# 3. Resolve compose helper (automatically includes setup/docker-compose.override.yml if present).
run_compose() {
  if [ -f setup/docker-compose.override.yml ]; then
    # shellcheck disable=SC2086
    $COMPOSE_BIN --env-file setup/.env -f setup/docker-compose.yml -f setup/docker-compose.override.yml "$@"
  else
    # shellcheck disable=SC2086
    $COMPOSE_BIN --env-file setup/.env -f setup/docker-compose.yml "$@"
  fi
}

echo "==> Deploy root: $DEPLOY_ROOT"
echo "==> Runtime: $CONTAINER ($COMPOSE_BIN)"
if [ -f setup/docker-compose.override.yml ]; then
  echo "==> Using override: setup/docker-compose.override.yml"
fi

# 4. Resolve and validate tar archive (and optional SHA-256 manifest) before mutating anything.
chmod 600 setup/.env 2>/dev/null || true

EXPECTED_BUILD_ID=""
EXPECTED_ALEMBIC_HEAD=""
if [ -f deploy-manifest.json ]; then
  if command -v python3 >/dev/null 2>&1; then
    EXPECTED_BUILD_ID=$(python3 -c "import json; print(json.load(open('deploy-manifest.json', encoding='utf-8')).get('build_id',''))" 2>/dev/null || true)
    EXPECTED_ALEMBIC_HEAD=$(python3 -c "import json; print(json.load(open('deploy-manifest.json', encoding='utf-8')).get('alembic_head',''))" 2>/dev/null || true)
    MANIFEST_INFO=$(python3 -c "import json; d=json.load(open('deploy-manifest.json', encoding='utf-8')); print(d.get('product_version','?'), d.get('build_id','?'))" 2>/dev/null || true)
    if [ -n "$MANIFEST_INFO" ]; then
      echo "==> Deploy manifest: $MANIFEST_INFO"
    fi
  fi
fi

if [ "$NO_LOAD" -eq 0 ]; then
  if [ -z "$TAR_FILE" ]; then
    if [ -f "$HOME/khomelib-images.tar" ]; then
      TAR_FILE="$HOME/khomelib-images.tar"
    elif [ -f "$DEPLOY_ROOT/khomelib-images.tar" ]; then
      TAR_FILE="$DEPLOY_ROOT/khomelib-images.tar"
    else
      echo "Error: images tar not found. Pass path as argument or use --no-load." >&2
      exit 1
    fi
  elif [ ! -f "$TAR_FILE" ]; then
    echo "Error: tar file not found: $TAR_FILE" >&2
    exit 1
  fi

  if [ -f deploy-manifest.json ] && command -v sha256sum >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
    EXPECTED_SHA=$(python3 -c "import json; print(json.load(open('deploy-manifest.json', encoding='utf-8')).get('images_tar_sha256',''))" 2>/dev/null || true)
    if [ -n "$EXPECTED_SHA" ]; then
      ACTUAL_SHA=$(sha256sum "$TAR_FILE" | awk '{print $1}')
      if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
        echo "Error: SHA-256 mismatch for $TAR_FILE (expected $EXPECTED_SHA, got $ACTUAL_SHA)." >&2
        exit 1
      fi
      echo "==> Verified SHA-256 for $TAR_FILE"
    fi
  fi
fi

# 5. Load prebuilt images and normalize cross-runtime RepoTags before checking migrations.
if [ "$NO_LOAD" -eq 0 ]; then
  echo "==> Loading images from $TAR_FILE..."
  "$CONTAINER" load -i "$TAR_FILE"
  if [ "$KEEP_TAR" -eq 0 ]; then
    rm -f "$TAR_FILE"
    echo "==> Removed $TAR_FILE"
  fi
fi

# Podman saves localhost/*; Docker saves docker.io/library/*.
for img in khomelib-setup-backend:local khomelib-setup-frontend:local; do
  if [ "$CONTAINER" = "docker" ]; then
    if docker image inspect "localhost/$img" >/dev/null 2>&1; then
      echo "==> Retagging localhost/$img -> $img for Docker Compose..."
      docker tag "localhost/$img" "$img"
      docker rmi "localhost/$img" >/dev/null 2>&1 || true
    fi
  elif [ "$CONTAINER" = "podman" ]; then
    if podman image inspect "docker.io/library/$img" >/dev/null 2>&1; then
      echo "==> Retagging docker.io/library/$img -> localhost/$img for Podman Compose..."
      podman tag "docker.io/library/$img" "localhost/$img"
    fi
  fi
done

# 6. Pre-upgrade PostgreSQL backup (only when Alembic migrations are pending or --backup is passed).
mkdir -p data/runtime/db-backups
if [ "$SKIP_BACKUP" -eq 1 ]; then
  echo "==> Skipping backup (--skip-backup)."
elif ! run_compose ps --status running --services 2>/dev/null | grep -qx "postgres"; then
  echo "==> Postgres is not running yet (initial install); skipping backup."
elif [ "$FORCE_BACKUP" -eq 1 ]; then
  echo "==> Creating pre-upgrade PostgreSQL backup (--backup)..."
  run_compose exec -T postgres sh /usr/local/bin/postgres-dump.sh
else
  CURRENT_DB_REV=$(run_compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT version_num FROM alembic_version LIMIT 1" 2>/dev/null | tr -d '[:space:]' || true)
  TARGET_DB_REV="$EXPECTED_ALEMBIC_HEAD"
  if [ -z "$TARGET_DB_REV" ]; then
    TARGET_DB_REV=$("$CONTAINER" run --rm khomelib-setup-backend:local uv run alembic heads 2>/dev/null | awk '{print $1}' | head -n 1 || true)
  fi

  if [ -n "$CURRENT_DB_REV" ] && [ -n "$TARGET_DB_REV" ] && [ "$CURRENT_DB_REV" = "$TARGET_DB_REV" ]; then
    echo "==> Database already at Alembic revision $CURRENT_DB_REV (no pending migrations); skipping backup."
  else
    echo "==> Pending database migration (${CURRENT_DB_REV:-empty} -> ${TARGET_DB_REV:-unknown}); creating pre-upgrade PostgreSQL backup..."
    run_compose exec -T postgres sh /usr/local/bin/postgres-dump.sh
  fi
fi

# 7. Start containers without building and run Alembic migrations.
echo "==> Starting containers (--no-build)..."
run_compose up -d --no-build --wait --wait-timeout 180

echo "==> Applying Alembic migrations..."
run_compose exec -T backend uv run alembic upgrade head

# 8. Post-deploy verification.
echo "==> Checking /library access inside backend..."
if ! run_compose exec -T backend ls /library >/dev/null 2>&1; then
  echo "WARNING: backend cannot read /library (Permission denied)." >&2
  echo "If using NFS (e.g. QNAP/Synology), configure user UID:GID in setup/docker-compose.override.yml." >&2
fi

BUILD_ID=$(run_compose exec -T frontend printenv KHOMELIB_BUILD_ID 2>/dev/null | tr -d '\r' || true)
if [ -n "$BUILD_ID" ]; then
  echo "==> Active frontend build: $BUILD_ID"
fi
if [ -n "$EXPECTED_BUILD_ID" ] && [ "$BUILD_ID" != "$EXPECTED_BUILD_ID" ]; then
  echo "Error: active frontend build ($BUILD_ID) does not match deploy-manifest.json ($EXPECTED_BUILD_ID)." >&2
  exit 1
fi

if command -v curl >/dev/null 2>&1; then
  echo "==> Verifying endpoints on https://127.0.0.1:${SETUP_HTTP_PORT}..."
  curl -fsSk "https://127.0.0.1:${SETUP_HTTP_PORT}/api/v1/health/ready"
  echo
  opds_code=$(curl -sSk -o /dev/null -w "%{http_code}" "https://127.0.0.1:${SETUP_HTTP_PORT}/opds/v1")
  echo "OPDS $opds_code"
  if [ "$opds_code" != "200" ] && [ "$opds_code" != "401" ]; then
    echo "Error: unexpected OPDS status: $opds_code" >&2
    exit 1
  fi
  curl -fsSk -o /dev/null -w "SITE %{http_code}\n" "https://127.0.0.1:${SETUP_HTTP_PORT}/"
  curl -fsSk -o /dev/null -w "MANIFEST %{http_code}\n" "https://127.0.0.1:${SETUP_HTTP_PORT}/manifest.webmanifest"
  curl -fsSk -o /dev/null -w "SW %{http_code}\n" "https://127.0.0.1:${SETUP_HTTP_PORT}/sw.js"
  curl -fsSk -o /dev/null -w "CA %{http_code}\n" "https://127.0.0.1:${SETUP_HTTP_PORT}/install/root.crt"
  curl -fsS -o /dev/null -w "TUNNEL %{http_code}\n" "http://127.0.0.1:${SETUP_TUNNEL_PORT}/api/v1/health/live"
else
  echo "==> curl not found; skipping HTTP endpoint checks."
fi

echo "==> Deploy complete."
