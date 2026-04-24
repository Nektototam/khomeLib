#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=.specify/scripts/bash/common.sh
source "$SCRIPT_DIR/common.sh"

json=false
help=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        --json)
            json=true
            shift
            ;;
        --help|-h)
            help=true
            shift
            ;;
        *)
            printf 'Unknown option: %s\n' "$1" >&2
            exit 1
            ;;
    esac
done

if [[ "$help" == "true" ]]; then
    cat <<'EOF'
Usage: setup-plan.sh [--json] [--help]
EOF
    exit 0
fi

get_feature_paths_env

test_feature_branch "$CURRENT_BRANCH" "$HAS_GIT"

mkdir -p "$FEATURE_DIR"

template="$(resolve_template 'plan-template' "$REPO_ROOT" || true)"
if [[ -n "$template" && -f "$template" ]]; then
    cp "$template" "$IMPL_PLAN"
    printf 'Copied plan template to %s\n' "$IMPL_PLAN" >&2
else
    printf 'Warning: Plan template not found\n' >&2
    : > "$IMPL_PLAN"
fi

if [[ "$json" == "true" ]]; then
    python3 - <<PY
import json
print(json.dumps({
    "FEATURE_SPEC": ${FEATURE_SPEC@Q},
    "IMPL_PLAN": ${IMPL_PLAN@Q},
    "SPECS_DIR": ${FEATURE_DIR@Q},
    "BRANCH": ${CURRENT_BRANCH@Q},
    "HAS_GIT": ${HAS_GIT@Q},
}, ensure_ascii=False))
PY
else
    printf 'FEATURE_SPEC: %s\n' "$FEATURE_SPEC"
    printf 'IMPL_PLAN: %s\n' "$IMPL_PLAN"
    printf 'SPECS_DIR: %s\n' "$FEATURE_DIR"
    printf 'BRANCH: %s\n' "$CURRENT_BRANCH"
    printf 'HAS_GIT: %s\n' "$HAS_GIT"
fi
