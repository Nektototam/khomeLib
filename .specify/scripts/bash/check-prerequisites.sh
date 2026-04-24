#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=.specify/scripts/bash/common.sh
source "$SCRIPT_DIR/common.sh"

json=false
require_tasks=false
include_tasks=false
paths_only=false
help=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        --json)
            json=true
            shift
            ;;
        --require-tasks)
            require_tasks=true
            shift
            ;;
        --include-tasks)
            include_tasks=true
            shift
            ;;
        --paths-only)
            paths_only=true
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
Usage: check-prerequisites.sh [OPTIONS]

Consolidated prerequisite checking for Spec-Driven Development workflow.

OPTIONS:
  --json            Output in JSON format
  --require-tasks   Require tasks.md to exist (for implementation phase)
  --include-tasks   Include tasks.md in AVAILABLE_DOCS list
  --paths-only      Only output path variables (no prerequisite validation)
  --help, -h        Show this help message
EOF
    exit 0
fi

get_feature_paths_env

test_feature_branch "$CURRENT_BRANCH" "$HAS_GIT"

if [[ "$paths_only" == "true" ]]; then
    if [[ "$json" == "true" ]]; then
        python3 - <<PY
import json
print(json.dumps({
    "REPO_ROOT": ${REPO_ROOT@Q},
    "BRANCH": ${CURRENT_BRANCH@Q},
    "FEATURE_DIR": ${FEATURE_DIR@Q},
    "FEATURE_SPEC": ${FEATURE_SPEC@Q},
    "IMPL_PLAN": ${IMPL_PLAN@Q},
    "TASKS": ${TASKS@Q},
}, ensure_ascii=False))
PY
    else
        printf 'REPO_ROOT: %s\n' "$REPO_ROOT"
        printf 'BRANCH: %s\n' "$CURRENT_BRANCH"
        printf 'FEATURE_DIR: %s\n' "$FEATURE_DIR"
        printf 'FEATURE_SPEC: %s\n' "$FEATURE_SPEC"
        printf 'IMPL_PLAN: %s\n' "$IMPL_PLAN"
        printf 'TASKS: %s\n' "$TASKS"
    fi
    exit 0
fi

if [[ ! -d "$FEATURE_DIR" ]]; then
    printf 'ERROR: Feature directory not found: %s\n' "$FEATURE_DIR"
    printf 'Run /speckit.specify first to create the feature structure.\n'
    exit 1
fi

if [[ ! -f "$IMPL_PLAN" ]]; then
    printf 'ERROR: plan.md not found in %s\n' "$FEATURE_DIR"
    printf 'Run /speckit.plan first to create the implementation plan.\n'
    exit 1
fi

if [[ "$require_tasks" == "true" && ! -f "$TASKS" ]]; then
    printf 'ERROR: tasks.md not found in %s\n' "$FEATURE_DIR"
    printf 'Run /speckit.tasks first to create the task list.\n'
    exit 1
fi

available_docs=()
[[ -f "$RESEARCH" ]] && available_docs+=("research.md")
[[ -f "$DATA_MODEL" ]] && available_docs+=("data-model.md")
if [[ -d "$CONTRACTS_DIR" ]] && find "$CONTRACTS_DIR" -mindepth 1 -print -quit 2>/dev/null | grep -q .; then
    available_docs+=("contracts/")
fi
[[ -f "$QUICKSTART" ]] && available_docs+=("quickstart.md")
if [[ "$include_tasks" == "true" && -f "$TASKS" ]]; then
    available_docs+=("tasks.md")
fi

if [[ "$json" == "true" ]]; then
    docs_payload="$(printf '%s\n' "${available_docs[@]}" | python3 -c 'import json, sys; print(json.dumps([line.rstrip("\n") for line in sys.stdin if line.rstrip("\n")], ensure_ascii=False))')"
    python3 - <<PY
import json
print(json.dumps({
    "FEATURE_DIR": ${FEATURE_DIR@Q},
    "AVAILABLE_DOCS": json.loads(${docs_payload@Q}),
}, ensure_ascii=False))
PY
else
    printf 'FEATURE_DIR:%s\n' "$FEATURE_DIR"
    printf 'AVAILABLE_DOCS:\n'
    test_file_exists "$RESEARCH" 'research.md' >/dev/null || true
    test_file_exists "$DATA_MODEL" 'data-model.md' >/dev/null || true
    test_dir_has_files "$CONTRACTS_DIR" 'contracts/' >/dev/null || true
    test_file_exists "$QUICKSTART" 'quickstart.md' >/dev/null || true
    if [[ "$include_tasks" == "true" ]]; then
        test_file_exists "$TASKS" 'tasks.md' >/dev/null || true
    fi
fi
