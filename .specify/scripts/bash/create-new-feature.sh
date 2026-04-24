#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=.specify/scripts/bash/common.sh
source "$SCRIPT_DIR/common.sh"

json=false
short_name=""
number=0
timestamp=false
help=false
description_parts=()

while [[ $# -gt 0 ]]; do
    case "$1" in
        --json)
            json=true
            shift
            ;;
        --short-name)
            short_name="${2:-}"
            shift 2
            ;;
        --number)
            number="${2:-0}"
            shift 2
            ;;
        --timestamp)
            timestamp=true
            shift
            ;;
        --help|-h)
            help=true
            shift
            ;;
        --)
            shift
            while [[ $# -gt 0 ]]; do
                description_parts+=("$1")
                shift
            done
            ;;
        *)
            description_parts+=("$1")
            shift
            ;;
    esac
done

if [[ "$help" == "true" ]]; then
    cat <<'EOF'
Usage: create-new-feature.sh [--json] [--short-name <name>] [--number N] [--timestamp] <feature description>
EOF
    exit 0
fi

if [[ ${#description_parts[@]} -eq 0 ]]; then
    printf 'Usage: create-new-feature.sh [--json] [--short-name <name>] [--number N] [--timestamp] <feature description>\n' >&2
    exit 1
fi

feature_desc="${description_parts[*]}"
feature_desc="${feature_desc#${feature_desc%%[![:space:]]*}}"
feature_desc="${feature_desc%${feature_desc##*[![:space:]]}}"

if [[ -z "$feature_desc" ]]; then
    printf 'Error: Feature description cannot be empty or contain only whitespace\n' >&2
    exit 1
fi

get_highest_number_from_specs() {
    local specs_dir="$1"
    local highest=0
    [[ -d "$specs_dir" ]] || {
        printf '0\n'
        return 0
    }

    local entry name num
    while IFS= read -r -d '' entry; do
        name="$(basename "$entry")"
        if [[ "$name" =~ ^([0-9]{3,})- ]] && [[ ! "$name" =~ ^[0-9]{8}-[0-9]{6}- ]]; then
            num=$((10#${BASH_REMATCH[1]}))
            if (( num > highest )); then
                highest=$num
            fi
        fi
    done < <(find "$specs_dir" -mindepth 1 -maxdepth 1 -type d -print0 2>/dev/null)

    printf '%s\n' "$highest"
}

get_highest_number_from_branches() {
    local highest=0
    command -v git >/dev/null 2>&1 || {
        printf '0\n'
        return 0
    }

    local branch clean_branch num
    while IFS= read -r branch; do
        clean_branch="${branch#* }"
        clean_branch="${clean_branch#remotes/}"
        clean_branch="${clean_branch#*/}"
        if [[ "$clean_branch" =~ ^([0-9]{3,})- ]] && [[ ! "$clean_branch" =~ ^[0-9]{8}-[0-9]{6}- ]]; then
            num=$((10#${BASH_REMATCH[1]}))
            if (( num > highest )); then
                highest=$num
            fi
        fi
    done < <(git branch -a 2>/dev/null || true)

    printf '%s\n' "$highest"
}

get_next_branch_number() {
    local specs_dir="$1"
    git fetch --all --prune >/dev/null 2>&1 || true

    local highest_branch highest_spec
    highest_branch="$(get_highest_number_from_branches)"
    highest_spec="$(get_highest_number_from_specs "$specs_dir")"

    if (( highest_branch > highest_spec )); then
        printf '%s\n' $((highest_branch + 1))
    else
        printf '%s\n' $((highest_spec + 1))
    fi
}

convert_to_clean_branch_name() {
    python3 - "$1" <<'PY'
import re
import sys
name = sys.argv[1].lower()
name = re.sub(r'[^a-z0-9]+', '-', name)
name = re.sub(r'-{2,}', '-', name).strip('-')
print(name)
PY
}

generate_branch_suffix() {
    python3 - "$1" <<'PY'
import re
import sys

description = sys.argv[1]
stop_words = {
    'i', 'a', 'an', 'the', 'to', 'for', 'of', 'in', 'on', 'at', 'by', 'with', 'from',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
    'do', 'does', 'did', 'will', 'would', 'should', 'could', 'can', 'may', 'might', 'must', 'shall',
    'this', 'that', 'these', 'those', 'my', 'your', 'our', 'their',
    'want', 'need', 'add', 'get', 'set'
}
clean = re.sub(r'[^a-z0-9\s]', ' ', description.lower())
words = [word for word in clean.split() if word]
meaningful = [word for word in words if word not in stop_words and len(word) >= 3]
if meaningful:
    max_words = 4 if len(meaningful) == 4 else 3
    print('-'.join(meaningful[:max_words]))
else:
    fallback = re.sub(r'[^a-z0-9]+', '-', description.lower())
    fallback = re.sub(r'-{2,}', '-', fallback).strip('-')
    print('-'.join([part for part in fallback.split('-') if part][:3]))
PY
}

repo_root="$(get_repo_root)"
has_git=false
if test_has_git; then
    has_git=true
fi

cd "$repo_root"
mkdir -p "$repo_root/specs"
specs_dir="$repo_root/specs"

if [[ -n "$short_name" ]]; then
    branch_suffix="$(convert_to_clean_branch_name "$short_name")"
else
    branch_suffix="$(generate_branch_suffix "$feature_desc")"
fi

if [[ "$timestamp" == "true" && "$number" != "0" ]]; then
    printf '[specify] Warning: --number is ignored when --timestamp is used\n' >&2
    number=0
fi

if [[ "$timestamp" == "true" ]]; then
    feature_num="$(date '+%Y%m%d-%H%M%S')"
    branch_name="$feature_num-$branch_suffix"
else
    if [[ "$number" == "0" ]]; then
        if [[ "$has_git" == "true" ]]; then
            number="$(get_next_branch_number "$specs_dir")"
        else
            number=$(( $(get_highest_number_from_specs "$specs_dir") + 1 ))
        fi
    fi

    printf -v feature_num '%03d' "$number"
    branch_name="$feature_num-$branch_suffix"
fi

max_branch_length=244
if (( ${#branch_name} > max_branch_length )); then
    prefix_length=$((${#feature_num} + 1))
    max_suffix_length=$((max_branch_length - prefix_length))
    truncated_suffix="${branch_suffix:0:max_suffix_length}"
    truncated_suffix="${truncated_suffix%-}"
    original_branch_name="$branch_name"
    branch_name="$feature_num-$truncated_suffix"
    printf "%s\n" "[specify] Warning: Branch name exceeded GitHub's 244-byte limit" >&2
    printf '[specify] Original: %s (%s bytes)\n' "$original_branch_name" "${#original_branch_name}" >&2
    printf '[specify] Truncated to: %s (%s bytes)\n' "$branch_name" "${#branch_name}" >&2
fi

if [[ "$has_git" == "true" ]]; then
    if ! git checkout -q -b "$branch_name" >/dev/null 2>&1; then
        if git branch --list "$branch_name" >/dev/null 2>&1 && [[ -n "$(git branch --list "$branch_name")" ]]; then
            if [[ "$timestamp" == "true" ]]; then
                printf 'Error: Branch %q already exists. Rerun to get a new timestamp or use a different --short-name.\n' "$branch_name" >&2
            else
                printf 'Error: Branch %q already exists. Please use a different feature name or specify a different number with --number.\n' "$branch_name" >&2
            fi
        else
            printf 'Error: Failed to create git branch %q. Please check your git configuration and try again.\n' "$branch_name" >&2
        fi
        exit 1
    fi
else
    printf '[specify] Warning: Git repository not detected; skipped branch creation for %s\n' "$branch_name" >&2
fi

feature_dir="$specs_dir/$branch_name"
mkdir -p "$feature_dir"

template="$(resolve_template 'spec-template' "$repo_root" || true)"
spec_file="$feature_dir/spec.md"
if [[ -n "$template" && -f "$template" ]]; then
    cp "$template" "$spec_file"
else
    : > "$spec_file"
fi

export SPECIFY_FEATURE="$branch_name"

if [[ "$json" == "true" ]]; then
    python3 - <<PY
import json
print(json.dumps({
    "BRANCH_NAME": ${branch_name@Q},
    "SPEC_FILE": ${spec_file@Q},
    "FEATURE_NUM": ${feature_num@Q},
    "HAS_GIT": ${has_git@Q},
}, ensure_ascii=False))
PY
else
    printf 'BRANCH_NAME: %s\n' "$branch_name"
    printf 'SPEC_FILE: %s\n' "$spec_file"
    printf 'FEATURE_NUM: %s\n' "$feature_num"
    printf 'HAS_GIT: %s\n' "$has_git"
    printf 'SPECIFY_FEATURE environment variable set to: %s\n' "$branch_name"
fi
