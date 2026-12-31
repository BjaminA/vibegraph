#!/usr/bin/env bash
# Loads last night's dumps into a spare database and counts what came back.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/alert.sh"

for database in $DATABASES; do
  spare="rehearsal_$database"
  dropdb --if-exists "$spare"
  createdb "$spare"
  if ! INTO="$spare" bash "$HERE/restore.sh" "$database"; then
    alert "the newest dump of $database does not load"
    continue
  fi
  rows="$(psql --tuples-only --no-align --file "$HERE/../sql/row_counts.sql" "$spare")"
  [ "${rows:-0}" -gt 0 ] || alert "the newest dump of $database is empty"
  dropdb "$spare"
  say "$database came back with $rows rows"
done
