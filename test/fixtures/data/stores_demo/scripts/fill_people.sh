#!/usr/bin/env bash
# A root that carries its own subfolder: the family starts there.
set -euo pipefail
CACHE_ROOT="${PROJECT_ROOT}/output_cache/people"
KEY="$1"
OUT="${CACHE_ROOT}/${KEY}/profile.json"
printf '%s\n' "{}" > "$OUT"
