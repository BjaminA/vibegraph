#!/usr/bin/env bash
# Dumps every database and copies each dump to the storage host.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/offsite.sh"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

for database in $DATABASES; do
  file="$work/$(date -u +%Y%m%d)-$database.sql.gz"
  pg_dump --no-owner "$database" | gzip > "$file"
  offsite_put "$file" "$database"
  echo "$(date -u +%F),$database,$(stat -c %s "$file")" >> "$STATE_DIR/dumps.csv"
  say "dumped $database"
done
