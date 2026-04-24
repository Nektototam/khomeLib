#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
TARGET="$SCRIPT_DIR/../bash/check-prerequisites.sh"

args=()
while [[ $# -gt 0 ]]; do
    case "$1" in
        -Json) args+=(--json) ;;
        -RequireTasks) args+=(--require-tasks) ;;
        -IncludeTasks) args+=(--include-tasks) ;;
        -PathsOnly) args+=(--paths-only) ;;
        -Help|-h|--help) args+=(--help) ;;
        *) args+=("$1") ;;
    esac
    shift
done

exec "$TARGET" "${args[@]}"
