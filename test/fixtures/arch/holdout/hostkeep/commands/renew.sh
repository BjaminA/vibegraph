#!/usr/bin/env bash
# Asks for a new certificate for each domain with under 21 days left.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/tls.sh"

renewed=0
for domain in $DOMAINS; do
  [ "$(tls_days_left "$domain")" -lt 21 ] || continue
  certbot certonly --non-interactive --webroot --webroot-path /srv/acme --domain "$domain"
  cat "/etc/letsencrypt/live/$domain/fullchain.pem" "/etc/letsencrypt/live/$domain/privkey.pem" > "$(tls_file "$domain")"
  renewed=$(( renewed + 1 ))
  say "renewed $domain"
done

if [ "$renewed" -gt 0 ]; then
  haproxy -c -f /etc/haproxy/haproxy.cfg
  systemctl reload haproxy
fi
