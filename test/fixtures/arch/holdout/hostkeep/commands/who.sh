#!/usr/bin/env bash
# Lists everyone who can sign in, with the day they last did.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"

for file in "$KEYS_DIR"/*; do
  [ -f "$file" ] || continue
  user="$(basename "$file")"
  seen="$(last --limit 1 --time-format iso "$user" | awk 'NR == 1 { print $4 }')"
  printf '%-20s %2d keys  last seen %s\n' "$user" "$(wc -l < "$file")" "${seen:-never}"
done
