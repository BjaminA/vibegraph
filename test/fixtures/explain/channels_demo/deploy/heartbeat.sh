#!/usr/bin/env bash
# Reports the host's health and opens an issue when it is down.
set -euo pipefail

TOKEN="$(cat "$HOME/.config/heartbeat/token")"

main() {
  if curl -fsS http://127.0.0.1:8080/health >/dev/null; then
    curl -fsS -H "Authorization: Bearer ${TOKEN}" https://api.github.com/repos/acme/site/dispatches -d '{"event_type":"up"}'
  else
    curl -fsS --config <(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN") https://api.github.com/repos/acme/site/issues -d '{"title":"down"}'
  fi
  runuser -u nobody -- logger "heartbeat done"
}

main "$@"
