#!/usr/bin/env bash
set -euo pipefail

# VS Code extension cleanup helper for the khomeLib workspace.
#
# Usage:
#   bash scripts/vscode/cleanup-extensions.sh plan
#   bash scripts/vscode/cleanup-extensions.sh safe
#   bash scripts/vscode/cleanup-extensions.sh aggressive
#   bash scripts/vscode/cleanup-extensions.sh list
#
# Modes:
#   plan        Show what would be removed and what would stay.
#   safe        Remove the low-risk candidates first.
#   aggressive  Remove safe + optional extensions for a leaner setup.
#   list        Print the currently installed extensions with versions.

CODE_BIN=${CODE_BIN:-code}
MODE=${1:-plan}

SAFE_REMOVE=(
  # Java dependents must come before redhat.java (dependency order)
  oracle.oracle-java
  vmware.vscode-boot-dev-pack
  vmware.vscode-spring-boot
  vscjava.vscode-spring-boot-dashboard
  vscjava.vscode-spring-initializr
  vscjava.vscode-java-pack
  vscjava.vscode-java-test
  vscjava.vscode-java-debug
  vscjava.vscode-java-dependency
  vscjava.vscode-gradle
  vscjava.vscode-maven
  # Now safe to remove the base language support
  redhat.java
  redhat.fabric8-analytics
  redhat.vscode-commons
  redhat.vscode-redhat-account
  donjayamanne.python-environment-manager
  ms-python.black-formatter
  ms-python.flake8
  ms-python.isort
  cstrap.python-snippets
  kevinrose.vsc-python-indent
  yy0931.vscode-sqlite3-editor
  emmanuelbeziat.vscode-great-icons
  wyattferguson.jinja2-snippet-kit
  noxiz.jinja-snippets
  octref.vscode-json-transform
  oliversturm.fix-json
  zainchen.json
  ahebrank.yaml2json
  chris-rimmer.liquibase-snippets
  grapecity.gc-excelviewer
  cweijan.vscode-office
)

OPTIONAL_REMOVE=(
  github.codespaces
  github.remotehub
  ms-vscode.remote-explorer
  ms-vscode.remote-repositories
  ms-vscode-remote.remote-ssh
  ms-vscode-remote.remote-ssh-edit
  ms-vscode-remote.remote-wsl
  ms-vscode-remote.remote-containers
  ms-vscode-remote.vscode-remote-extensionpack
  ms-kubernetes-tools.vscode-kubernetes-tools
  ms-mssql.data-workspace-vscode
  ms-mssql.sql-database-projects-vscode
  postman.postman-for-vscode
  redhat.ansible
  ms-edgedevtools.vscode-edge-devtools
  ritwickdey.liveserver
  shd101wyy.markdown-preview-enhanced
  tomoki1207.pdf
  valentjn.vscode-ltex
)

KEEP_CORE=(
  github.copilot-chat
  github.vscode-pull-request-github
  planet57.vscode-beads
  alfredoperez.speckit-companion
  ms-python.python
  ms-python.vscode-pylance
  ms-python.debugpy
  charliermarsh.ruff
  dbaeumer.vscode-eslint
  esbenp.prettier-vscode
  bradlc.vscode-tailwindcss
  editorconfig.editorconfig
  davidanson.vscode-markdownlint
  redhat.vscode-yaml
  ms-azuretools.vscode-docker
  task.vscode-task
  pkief.material-icon-theme
  alexcvzz.vscode-sqlite
  samuelcolvin.jinjahtml
)

usage() {
  cat <<'EOF'
Usage:
  bash scripts/vscode/cleanup-extensions.sh [plan|safe|aggressive|list]

Examples:
  bash scripts/vscode/cleanup-extensions.sh plan
  bash scripts/vscode/cleanup-extensions.sh safe
  bash scripts/vscode/cleanup-extensions.sh aggressive
EOF
}

require_code() {
  if ! command -v "$CODE_BIN" >/dev/null 2>&1; then
    echo "Error: VS Code CLI '$CODE_BIN' was not found in PATH." >&2
    echo "Tip: open VS Code Command Palette and run 'Shell Command: Install code command in PATH'." >&2
    exit 1
  fi
}

mapfile_installed() {
  mapfile -t INSTALLED < <("$CODE_BIN" --list-extensions)
}

is_installed() {
  local extension="$1"
  local item
  for item in "${INSTALLED[@]}"; do
    [[ "$item" == "$extension" ]] && return 0
  done
  return 1
}

print_group() {
  local title="$1"
  shift
  local items=("$@")
  local item

  echo "$title"
  for item in "${items[@]}"; do
    if is_installed "$item"; then
      echo "  - $item"
    else
      echo "  - $item (not installed)"
    fi
  done
  echo
}

remove_group() {
  local label="$1"
  shift
  local items=("$@")
  local item
  local removed=0
  local skipped=0

  echo "==> $label"
  for item in "${items[@]}"; do
    if is_installed "$item"; then
      echo "Removing $item"
      if "$CODE_BIN" --uninstall-extension "$item" 2>&1; then
        removed=$((removed + 1))
      else
        echo "  WARNING: could not uninstall $item (possibly still a dependency) — skipping"
        skipped=$((skipped + 1))
      fi
    else
      echo "Skipping $item (not installed)"
      skipped=$((skipped + 1))
    fi
  done

  echo "Done: removed=$removed, skipped=$skipped"
  echo
}

show_plan() {
  mapfile_installed
  local total_installed="${#INSTALLED[@]}"

  echo "Installed extensions: $total_installed"
  echo
  print_group "Safe removal candidates:" "${SAFE_REMOVE[@]}"
  print_group "Optional aggressive removal candidates:" "${OPTIONAL_REMOVE[@]}"
  print_group "Core extensions to keep:" "${KEEP_CORE[@]}"

  cat <<'EOF'
Next steps:
  1. Review the candidates above.
  2. Run 'bash scripts/vscode/cleanup-extensions.sh safe' for the first pass.
  3. If the environment still feels heavy, run 'bash scripts/vscode/cleanup-extensions.sh aggressive'.
EOF
}

list_extensions() {
  "$CODE_BIN" --list-extensions --show-versions | sort
}

run_safe() {
  mapfile_installed
  remove_group "Removing safe candidates" "${SAFE_REMOVE[@]}"
  echo "Remaining extension count: $("$CODE_BIN" --list-extensions | wc -l | tr -d ' ')"
}

run_aggressive() {
  mapfile_installed
  remove_group "Removing safe candidates" "${SAFE_REMOVE[@]}"
  mapfile_installed
  remove_group "Removing optional aggressive candidates" "${OPTIONAL_REMOVE[@]}"
  echo "Remaining extension count: $("$CODE_BIN" --list-extensions | wc -l | tr -d ' ')"
}

require_code

case "$MODE" in
  plan)
    show_plan
    ;;
  safe)
    run_safe
    ;;
  aggressive)
    run_aggressive
    ;;
  list)
    list_extensions
    ;;
  -h|--help|help)
    usage
    ;;
  *)
    echo "Unknown mode: $MODE" >&2
    usage >&2
    exit 1
    ;;
esac
