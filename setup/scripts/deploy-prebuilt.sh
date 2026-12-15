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

usage() {
  cat <<'EOF'
Usage: sh setup/scripts/deploy-prebuilt.sh [options] [images.tar]

Options:
  --no-load      Skip `docker/podman load` (use already loaded images)
  --keep-tar     Do not delete the tar archive after loading
  --skip-backup  Skip pre-upgrade PostgreSQL dump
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
LIBRARY_PATH=$(read_env_var KHOMELIB_LIBRARY_PATH)
SETUP_HTTP_PORT=$(read_env_var SETUP_HTTP_PORT)
[ -n "$SETUP_HTTP_PORT" ] || SETUP_HTTP_PORT="8080"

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

# 4. Resolve and validate tar archive before mutating anything.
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
fi

# 5. Pre-upgrade PostgreSQL backup if postgres is already running.
mkdir -p data/runtime/db-backups
if [ "$SKIP_BACKUP" -eq 0 ]; then
  if run_compose ps --status running --services 2>/dev/null | grep -qx "postgres"; then
    echo "==> Creating pre-upgrade PostgreSQL backup..."
    run_compose exec -T postgres sh /usr/local/bin/postgres-dump.sh
  else
    echo "==> Postgres is not running yet (initial install); skipping backup."
  fi
else
  echo "==> Skipping backup (--skip-backup)."
fi

# 6. Load prebuilt images.
if [ "$NO_LOAD" -eq 0 ]; then
  echo "==> Loading images from $TAR_FILE..."
  "$CONTAINER" load -i "$TAR_FILE"
  if [ "$KEEP_TAR" -eq 0 ]; then
    rm -f "$TAR_FILE"
    echo "==> Removed $TAR_FILE"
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
else
  echo "==> curl not found; skipping HTTP endpoint checks."
fi

echo "==> Deploy complete."
