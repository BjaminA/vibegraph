#!/usr/bin/env bash
# A quick look over the whole host. Exits 1 when something needs attention.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/offsite.sh"
source "$HERE/../lib/tls.sh"

bad=0
check() {
  local what="$1"
  shift
  if "$@"; then say "ok: $what"; else say "BAD: $what"; bad=1; fi
}

dumped_today() { offsite_list "$1" | grep -q "^$(date -u +%Y%m%d)"; }
tls_fine() { [ "$(tls_days_left "$1")" -gt 7 ]; }
disk_fine() { [ "$(df --output=pcent / | tail -n 1 | tr -dc 0-9)" -lt 85 ]; }
root_locked() { [ "$(passwd --status root | cut -d' ' -f2)" = "L" ]; }

for database in $DATABASES; do check "dump of $database" dumped_today "$database"; done
for domain in $DOMAINS; do check "certificate of $domain" tls_fine "$domain"; done
check "disk space" disk_fine
check "root cannot sign in" root_locked
exit "$bad"
