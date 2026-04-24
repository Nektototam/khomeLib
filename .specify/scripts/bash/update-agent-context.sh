#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=.specify/scripts/bash/common.sh
source "$SCRIPT_DIR/common.sh"

agent_type=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        --agent-type)
            agent_type="${2:-}"
            shift 2
            ;;
        --help|-h)
            cat <<'EOF'
Usage: update-agent-context.sh [--agent-type <agent>]
EOF
            exit 0
            ;;
        *)
            if [[ -z "$agent_type" ]]; then
                agent_type="$1"
                shift
            else
                printf 'Unknown argument: %s\n' "$1" >&2
                exit 1
            fi
            ;;
    esac
done

get_feature_paths_env

export SPECIFY_AGENT_TYPE="$agent_type"

python3 - "$REPO_ROOT" "$CURRENT_BRANCH" "$HAS_GIT" "$IMPL_PLAN" <<'PY'
from __future__ import annotations

import re
import sys
from datetime import date
from pathlib import Path

repo_root = Path(sys.argv[1])
current_branch = sys.argv[2]
has_git = sys.argv[3] == "true"
impl_plan = Path(sys.argv[4])
agent_type = __import__("os").environ.get("SPECIFY_AGENT_TYPE", "")

template_file = repo_root / ".specify" / "templates" / "agent-file-template.md"

agent_files = {
    "claude": repo_root / "CLAUDE.md",
    "gemini": repo_root / "GEMINI.md",
    "copilot": repo_root / ".github" / "agents" / "copilot-instructions.md",
    "cursor-agent": repo_root / ".cursor" / "rules" / "specify-rules.mdc",
    "qwen": repo_root / "QWEN.md",
    "opencode": repo_root / "AGENTS.md",
    "codex": repo_root / "AGENTS.md",
    "windsurf": repo_root / ".windsurf" / "rules" / "specify-rules.md",
    "junie": repo_root / ".junie" / "AGENTS.md",
    "kilocode": repo_root / ".kilocode" / "rules" / "specify-rules.md",
    "auggie": repo_root / ".augment" / "rules" / "specify-rules.md",
    "roo": repo_root / ".roo" / "rules" / "specify-rules.md",
    "codebuddy": repo_root / "CODEBUDDY.md",
    "qodercli": repo_root / "QODER.md",
    "amp": repo_root / "AGENTS.md",
    "shai": repo_root / "SHAI.md",
    "tabnine": repo_root / "TABNINE.md",
    "kiro-cli": repo_root / "AGENTS.md",
    "agy": repo_root / ".agent" / "rules" / "specify-rules.md",
    "bob": repo_root / "AGENTS.md",
    "vibe": repo_root / ".vibe" / "agents" / "specify-agents.md",
    "kimi": repo_root / "KIMI.md",
    "trae": repo_root / ".trae" / "rules" / "AGENTS.md",
    "pi": repo_root / "AGENTS.md",
    "iflow": repo_root / "IFLOW.md",
}

valid_agent_types = set(agent_files) | {"generic"}

def write_info(message: str) -> None:
    print(f"INFO: {message}")


def write_success(message: str) -> None:
    print(f"✓ {message}")


def write_warning(message: str) -> None:
    print(f"WARNING: {message}", file=sys.stderr)


def write_error(message: str) -> None:
    print(f"ERROR: {message}", file=sys.stderr)


def validate_environment() -> None:
    if not current_branch:
        write_error("Unable to determine current feature")
        if has_git:
            write_info("Make sure you're on a feature branch")
        else:
            write_info("Set SPECIFY_FEATURE environment variable or create a feature first")
        raise SystemExit(1)

    if not impl_plan.exists():
        write_error(f"No plan.md found at {impl_plan}")
        write_info("Ensure you are working on a feature with a corresponding spec directory")
        if not has_git:
            write_info("Use: export SPECIFY_FEATURE=your-feature-name or create a new feature first")
        raise SystemExit(1)

    if not template_file.exists():
        write_error(f"Template file not found at {template_file}")
        write_info("Run specify init to scaffold .specify/templates, or add agent-file-template.md there.")
        raise SystemExit(1)


def extract_plan_field(field_pattern: str) -> str:
    regex = re.compile(rf"^\*\*{re.escape(field_pattern)}\*\*: (.+)$")
    for line in impl_plan.read_text(encoding="utf-8").splitlines():
        match = regex.match(line)
        if not match:
            continue
        value = match.group(1).strip()
        if value not in {"NEEDS CLARIFICATION", "N/A"}:
            return value
    return ""


def parse_plan_data() -> tuple[str, str, str, str]:
    language = extract_plan_field("Language/Version")
    framework = extract_plan_field("Primary Dependencies")
    database = extract_plan_field("Storage")
    project_type = extract_plan_field("Project Type")

    if language:
        write_info(f"Found language: {language}")
    else:
        write_warning("No language information found in plan")
    if framework:
        write_info(f"Found framework: {framework}")
    if database and database != "N/A":
        write_info(f"Found database: {database}")
    if project_type:
        write_info(f"Found project type: {project_type}")

    return language, framework, database, project_type


def format_technology_stack(language: str, framework: str) -> str:
    parts = []
    if language and language != "NEEDS CLARIFICATION":
        parts.append(language)
    if framework and framework not in {"NEEDS CLARIFICATION", "N/A"}:
        parts.append(framework)
    return " + ".join(parts)


def get_project_structure(project_type: str) -> str:
    return "backend/\nfrontend/\ntests/" if "web" in project_type.lower() else "src/\ntests/"


def get_commands_for_language(language: str) -> str:
    if re.search(r"Python", language):
        return "cd src; pytest; ruff check ."
    if re.search(r"Rust", language):
        return "cargo test; cargo clippy"
    if re.search(r"JavaScript|TypeScript", language):
        return "npm test; npm run lint"
    return f"# Add commands for {language}" if language else "# Add commands for this project"


def get_language_conventions(language: str) -> str:
    return f"{language}: Follow standard conventions" if language else "General: Follow standard conventions"


def ensure_mdc_frontmatter(path: Path, content: str) -> str:
    if path.suffix != ".mdc" or content.startswith("---\n"):
        return content
    frontmatter = "---\ndescription: Project Development Guidelines\nglobs: [\"**/*\"]\nalwaysApply: true\n---\n\n"
    return frontmatter + content


def new_agent_file(target_file: Path, project_name: str, today: date, language: str, framework: str, database: str, project_type: str) -> bool:
    template = template_file.read_text(encoding="utf-8")
    tech_stack = ""
    if language and framework:
        tech_stack = f"- {language} + {framework} ({current_branch})"
    elif language:
        tech_stack = f"- {language} ({current_branch})"
    elif framework:
        tech_stack = f"- {framework} ({current_branch})"

    recent_change = ""
    if language and framework:
        recent_change = f"- {current_branch}: Added {language} + {framework}"
    elif language:
        recent_change = f"- {current_branch}: Added {language}"
    elif framework:
        recent_change = f"- {current_branch}: Added {framework}"

    content = (
        template.replace("[PROJECT NAME]", project_name)
        .replace("[DATE]", today.isoformat())
        .replace("[EXTRACTED FROM ALL PLAN.MD FILES]", tech_stack)
        .replace("[ACTUAL STRUCTURE FROM PLANS]", get_project_structure(project_type))
        .replace("[ONLY COMMANDS FOR ACTIVE TECHNOLOGIES]", get_commands_for_language(language))
        .replace("[LANGUAGE-SPECIFIC, ONLY FOR LANGUAGES IN USE]", get_language_conventions(language))
        .replace("[LAST 3 FEATURES AND WHAT THEY ADDED]", recent_change)
    )
    content = ensure_mdc_frontmatter(target_file, content)
    target_file.parent.mkdir(parents=True, exist_ok=True)
    target_file.write_text(content, encoding="utf-8")
    return True


def update_existing_agent_file(target_file: Path, today: date, language: str, framework: str, database: str) -> bool:
    content = target_file.read_text(encoding="utf-8")
    lines = content.splitlines()

    tech_stack = format_technology_stack(language, framework)
    new_tech_entries = []
    if tech_stack and tech_stack not in content:
        new_tech_entries.append(f"- {tech_stack} ({current_branch})")
    if database and database not in {"N/A", "NEEDS CLARIFICATION"} and database not in content:
        new_tech_entries.append(f"- {database} ({current_branch})")

    new_change_entry = ""
    if tech_stack:
        new_change_entry = f"- {current_branch}: Added {tech_stack}"
    elif database and database not in {"N/A", "NEEDS CLARIFICATION"}:
        new_change_entry = f"- {current_branch}: Added {database}"

    output: list[str] = []
    in_tech = False
    in_changes = False
    tech_added = False
    existing_changes = 0

    for line in lines:
        if line == "## Active Technologies":
            output.append(line)
            in_tech = True
            continue

        if in_tech and line.startswith("## "):
            if not tech_added and new_tech_entries:
                output.extend(new_tech_entries)
                tech_added = True
            output.append(line)
            in_tech = False
            continue

        if in_tech and not line.strip():
            if not tech_added and new_tech_entries:
                output.extend(new_tech_entries)
                tech_added = True
            output.append(line)
            continue

        if line == "## Recent Changes":
            output.append(line)
            if new_change_entry:
                output.append(new_change_entry)
            in_changes = True
            continue

        if in_changes and line.startswith("## "):
            output.append(line)
            in_changes = False
            continue

        if in_changes and line.startswith("- "):
            if existing_changes < 2:
                output.append(line)
                existing_changes += 1
            continue

        updated_line = re.sub(r"(\*\*)?Last updated(\*\*)?: .*\d{4}-\d{2}-\d{2}", f"Auto-generated from all feature plans. Last updated: {today.isoformat()}", line)
        output.append(updated_line)

    if in_tech and not tech_added and new_tech_entries:
        output.extend(new_tech_entries)

    updated_content = "\n".join(output)
    updated_content = ensure_mdc_frontmatter(target_file, updated_content)
    target_file.write_text(updated_content + ("\n" if content.endswith("\n") else ""), encoding="utf-8")
    return True


def update_agent_file(target_file: Path, agent_name: str, language: str, framework: str, database: str, project_type: str) -> bool:
    write_info(f"Updating {agent_name} context file: {target_file}")
    project_name = repo_root.name
    today = date.today()

    target_file.parent.mkdir(parents=True, exist_ok=True)

    if not target_file.exists():
        if new_agent_file(target_file, project_name, today, language, framework, database, project_type):
            write_success(f"Created new {agent_name} context file")
            return True
        write_error("Failed to create new agent file")
        return False

    try:
        if update_existing_agent_file(target_file, today, language, framework, database):
            write_success(f"Updated existing {agent_name} context file")
            return True
        write_error("Failed to update agent file")
        return False
    except Exception as exc:  # pragma: no cover - defensive path
        write_error(f"Cannot access or update existing file: {target_file}. {exc}")
        return False


def update_specific_agent(kind: str, language: str, framework: str, database: str, project_type: str) -> bool:
    if kind == "generic":
        write_info("Generic agent: no predefined context file. Use the agent-specific update script for your agent.")
        return True
    if kind not in valid_agent_types:
        write_error(
            "Unknown agent type {!r}. Expected: {}".format(
                kind,
                "|".join(sorted(valid_agent_types)),
            )
        )
        return False
    return update_agent_file(agent_files[kind], kind, language, framework, database, project_type)


def update_all_existing_agents(language: str, framework: str, database: str, project_type: str) -> bool:
    found = False
    ok = True
    for kind, target in agent_files.items():
        if target.exists():
            if not update_agent_file(target, kind, language, framework, database, project_type):
                ok = False
            found = True

    if not found:
        write_info("No existing agent files found, creating default Claude file...")
        if not update_agent_file(agent_files["claude"], "Claude Code", language, framework, database, project_type):
            ok = False
    return ok


def print_summary(language: str, framework: str, database: str) -> None:
    print()
    write_info("Summary of changes:")
    if language:
        print(f"  - Added language: {language}")
    if framework:
        print(f"  - Added framework: {framework}")
    if database and database != "N/A":
        print(f"  - Added database: {database}")
    print()
    write_info("Usage: ./update-agent-context.sh [--agent-type claude|gemini|copilot|cursor-agent|qwen|opencode|codex|windsurf|junie|kilocode|auggie|roo|codebuddy|amp|shai|tabnine|kiro-cli|agy|bob|vibe|qodercli|kimi|trae|pi|iflow|generic]")


validate_environment()
write_info(f"=== Updating agent context files for feature {current_branch} ===")
language, framework, database, project_type = parse_plan_data()

success = True
if agent_type:
    write_info(f"Updating specific agent: {agent_type}")
    success = update_specific_agent(agent_type, language, framework, database, project_type)
else:
    write_info("No agent specified, updating all existing agent files...")
    success = update_all_existing_agents(language, framework, database, project_type)

print_summary(language, framework, database)
if success:
    write_success("Agent context update completed successfully")
    raise SystemExit(0)
write_error("Agent context update completed with errors")
raise SystemExit(1)
PY
