#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
# shellcheck source=.specify/scripts/bash/common.sh
source "$SCRIPT_DIR/../bash/common.sh"
