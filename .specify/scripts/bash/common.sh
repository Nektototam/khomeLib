#!/usr/bin/env bash

find_specify_root() {
    local start_dir="${1:-$PWD}"
    local current

    current="$(cd "$start_dir" 2>/dev/null && pwd -P)" || return 1

    while true; do
        if [[ -d "$current/.specify" ]]; then
            printf '%s\n' "$current"
            return 0
        fi

        local parent
        parent="$(dirname "$current")"
        if [[ "$parent" == "$current" ]]; then
            return 1
        fi

        current="$parent"
    done
}

get_repo_root() {
    local specify_root
    if specify_root="$(find_specify_root "${1:-$PWD}" 2>/dev/null)"; then
        printf '%s\n' "$specify_root"
        return 0
    fi

    if command -v git >/dev/null 2>&1; then
        local git_root
        git_root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
        if [[ -n "$git_root" ]]; then
            printf '%s\n' "$git_root"
            return 0
        fi
    fi

    local script_root
    script_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
    printf '%s\n' "$script_root"
}

test_has_git() {
    command -v git >/dev/null 2>&1 || return 1

    local repo_root
    repo_root="$(get_repo_root)"

    [[ -e "$repo_root/.git" ]] || return 1
    git -C "$repo_root" rev-parse --is-inside-work-tree >/dev/null 2>&1
}

get_current_branch() {
    if [[ -n "${SPECIFY_FEATURE:-}" ]]; then
        printf '%s\n' "$SPECIFY_FEATURE"
        return 0
    fi

    local repo_root
    repo_root="$(get_repo_root)"

    if test_has_git; then
        local branch
        branch="$(git -C "$repo_root" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
        if [[ -n "$branch" ]]; then
            printf '%s\n' "$branch"
            return 0
        fi
    fi

    local specs_dir="$repo_root/specs"
    if [[ -d "$specs_dir" ]]; then
        local latest_feature=""
        local latest_timestamp=""
        local highest=0
        local entry name

        while IFS= read -r -d '' entry; do
            name="$(basename "$entry")"

            if [[ "$name" =~ ^([0-9]{8}-[0-9]{6})- ]]; then
                if [[ "${BASH_REMATCH[1]}" > "$latest_timestamp" ]]; then
                    latest_timestamp="${BASH_REMATCH[1]}"
                    latest_feature="$name"
                fi
            elif [[ -z "$latest_timestamp" && "$name" =~ ^([0-9]{3})- ]]; then
                local num=$((10#${BASH_REMATCH[1]}))
                if (( num > highest )); then
                    highest=$num
                    latest_feature="$name"
                fi
            fi
        done < <(find "$specs_dir" -mindepth 1 -maxdepth 1 -type d -print0 2>/dev/null)

        if [[ -n "$latest_feature" ]]; then
            printf '%s\n' "$latest_feature"
            return 0
        fi
    fi

    printf 'main\n'
}

test_feature_branch() {
    local branch="$1"
    local has_git="${2:-true}"

    if [[ "$has_git" != "true" ]]; then
        printf '[specify] Warning: Git repository not detected; skipped branch validation\n' >&2
        return 0
    fi

    if [[ ! "$branch" =~ ^[0-9]{3}- && ! "$branch" =~ ^[0-9]{8}-[0-9]{6}- ]]; then
        printf 'ERROR: Not on a feature branch. Current branch: %s\n' "$branch"
        printf 'Feature branches should be named like: 001-feature-name or 20260319-143022-feature-name\n'
        return 1
    fi
}

get_feature_dir() {
    local repo_root="$1"
    local branch="$2"

    printf '%s/specs/%s\n' "$repo_root" "$branch"
}

get_feature_paths_env() {
    REPO_ROOT="$(get_repo_root)"
    CURRENT_BRANCH="$(get_current_branch)"

    if test_has_git; then
        HAS_GIT=true
    else
        HAS_GIT=false
    fi

    FEATURE_DIR="$(get_feature_dir "$REPO_ROOT" "$CURRENT_BRANCH")"
    FEATURE_SPEC="$FEATURE_DIR/spec.md"
    IMPL_PLAN="$FEATURE_DIR/plan.md"
    TASKS="$FEATURE_DIR/tasks.md"
    RESEARCH="$FEATURE_DIR/research.md"
    DATA_MODEL="$FEATURE_DIR/data-model.md"
    QUICKSTART="$FEATURE_DIR/quickstart.md"
    CONTRACTS_DIR="$FEATURE_DIR/contracts"

    export REPO_ROOT CURRENT_BRANCH HAS_GIT FEATURE_DIR FEATURE_SPEC IMPL_PLAN TASKS RESEARCH DATA_MODEL QUICKSTART CONTRACTS_DIR
}

test_file_exists() {
    local path="$1"
    local description="$2"

    if [[ -f "$path" ]]; then
        printf '  ✓ %s\n' "$description"
        return 0
    fi

    printf '  ✗ %s\n' "$description"
    return 1
}

test_dir_has_files() {
    local path="$1"
    local description="$2"

    if [[ -d "$path" ]] && find "$path" -type f -print -quit 2>/dev/null | grep -q .; then
        printf '  ✓ %s\n' "$description"
        return 0
    fi

    printf '  ✗ %s\n' "$description"
    return 1
}

resolve_template() {
    local template_name="$1"
    local repo_root="$2"
    local base="$repo_root/.specify/templates"

    local override="$base/overrides/$template_name.md"
    if [[ -f "$override" ]]; then
        printf '%s\n' "$override"
        return 0
    fi

    local presets_dir="$repo_root/.specify/presets"
    if [[ -d "$presets_dir" ]]; then
        local registry_file="$presets_dir/.registry"
        local preset_id candidate

        if [[ -f "$registry_file" ]] && command -v python3 >/dev/null 2>&1; then
            while IFS= read -r preset_id; do
                [[ -n "$preset_id" ]] || continue
                candidate="$presets_dir/$preset_id/templates/$template_name.md"
                if [[ -f "$candidate" ]]; then
                    printf '%s\n' "$candidate"
                    return 0
                fi
            done < <(python3 - "$registry_file" <<'PY'
import json
import sys
from pathlib import Path

registry = Path(sys.argv[1])
try:
    data = json.loads(registry.read_text(encoding="utf-8"))
except Exception:
    sys.exit(0)

presets = data.get("presets", {})
ordered = sorted(
    presets.items(),
    key=lambda item: item[1].get("priority", 10) if isinstance(item[1], dict) else 10,
)
for preset_id, _ in ordered:
    print(preset_id)
PY
)
        fi

        while IFS= read -r candidate; do
            [[ -n "$candidate" ]] || continue
            candidate="$candidate/templates/$template_name.md"
            if [[ -f "$candidate" ]]; then
                printf '%s\n' "$candidate"
                return 0
            fi
        done < <(find "$presets_dir" -mindepth 1 -maxdepth 1 -type d ! -name '.*' | LC_ALL=C sort)
    fi

    local extensions_dir="$repo_root/.specify/extensions"
    if [[ -d "$extensions_dir" ]]; then
        local extension_dir
        while IFS= read -r extension_dir; do
            [[ -n "$extension_dir" ]] || continue
            local extension_candidate="$extension_dir/templates/$template_name.md"
            if [[ -f "$extension_candidate" ]]; then
                printf '%s\n' "$extension_candidate"
                return 0
            fi
        done < <(find "$extensions_dir" -mindepth 1 -maxdepth 1 -type d ! -name '.*' | LC_ALL=C sort)
    fi

    local core="$base/$template_name.md"
    if [[ -f "$core" ]]; then
        printf '%s\n' "$core"
        return 0
    fi

    return 1
}
