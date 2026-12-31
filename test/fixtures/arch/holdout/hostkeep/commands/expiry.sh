#!/usr/bin/env bash
# Warns about any certificate with a week or less to run.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/alert.sh"
source "$HERE/../lib/tls.sh"

for domain in $DOMAINS; do
  days="$(tls_days_left "$domain")"
  say "$domain: $days days"
  if [ "$days" -le 7 ]; then
    alert "the certificate for $domain runs out in $days days"
  fi
done
