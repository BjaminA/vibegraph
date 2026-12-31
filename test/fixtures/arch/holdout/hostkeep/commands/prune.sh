#!/usr/bin/env bash
# Removes dumps older than KEEP_DAYS, but never the first of a month.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/offsite.sh"

oldest="$(date -u -d "$KEEP_DAYS days ago" +%Y%m%d)"

for database in $DATABASES; do
  for name in $(offsite_list "$database"); do
    day="${name%%-*}"
    [ "$day" -lt "$oldest" ] || continue
    [ "${day:6:2}" != "01" ] || continue
    offsite_drop "$database" "$name"
    say "removed $name"
  done
done
