#!/usr/bin/env bash
# Runs one company script from its allow-list.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
case "$1" in
  accounts/run_ocr.sh) bash "${HERE}/../scripts/accounts/run_ocr.sh" ;;
  accounts/list.sh) bash "${HERE}/../scripts/accounts/list.sh" ;;
  *) echo "not allowed" >&2; exit 2 ;;
esac
