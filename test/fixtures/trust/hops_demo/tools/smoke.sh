#!/usr/bin/env bash
# A developer's smoke check: nothing in the project runs it.
set -euo pipefail
TARGET="$1"
curl -s "$TARGET" > /dev/null
echo "reachable"
