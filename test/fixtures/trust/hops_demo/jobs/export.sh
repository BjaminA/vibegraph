#!/usr/bin/env bash
# Run by the relay on the page's behalf: it fetches the document named.
set -euo pipefail
NAME="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
bash "${HERE}/fetch_doc.sh" "$NAME"
echo "done"
