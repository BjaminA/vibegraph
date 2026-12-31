#!/usr/bin/env bash
# restore <database> [name]: loads a dump, the newest unless one is named.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/offsite.sh"

database="${1:?which database?}"
target="${INTO:-$database}"
name="${2:-$(offsite_list "$database" | tail -n 1)}"
[ -n "$name" ] || fail "nothing is stored for $database"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
offsite_get "$database" "$name" "$work"
gunzip --stdout "$work/$name" | psql --quiet --set ON_ERROR_STOP=1 "$target"
say "loaded $name into $target"
