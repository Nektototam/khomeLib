#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
TARGET="$SCRIPT_DIR/../bash/update-agent-context.sh"

args=()
while [[ $# -gt 0 ]]; do
    case "$1" in
        -AgentType) args+=(--agent-type "$2"); shift ;;
        -Help|-h|--help) args+=(--help) ;;
        *) args+=("$1") ;;
    esac
    shift
done

exec "$TARGET" "${args[@]}"
