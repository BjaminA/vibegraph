#!/usr/bin/env bash
# Runs one data script and keeps its output under the cache root.
set -euo pipefail
CACHE_ROOT="${PROJECT_ROOT}/output_cache"
COMPANY_DIR="${CACHE_ROOT}/company"
SCRIPT="$1"
KEY="$2"
STEM="$(basename "$SCRIPT" .sh)"
SUBDIR="$(basename "$(dirname "$SCRIPT")")"
OUT_FILE="${COMPANY_DIR}/${KEY}/${SUBDIR}/${STEM}.json"
TMP="${OUT_FILE}.tmp.$$"
"$SCRIPT" "$KEY" > "$TMP" 2>&1
mv -f "$TMP" "$OUT_FILE"
echo "{\"script\":\"$STEM\"}" > "${OUT_FILE%.json}.meta.json"
