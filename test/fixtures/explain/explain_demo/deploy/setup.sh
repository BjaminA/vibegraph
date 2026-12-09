#!/usr/bin/env bash
# Installs the daily heartbeat on the host.
set -euo pipefail

BIN="$HOME/.local/bin"
TAG="# explain-demo heartbeat"

add_cron() {   # add_cron WHEN-AND-WHAT TAG: once, known by its tag
  if crontab -l 2>/dev/null | grep -qF "$2"; then
    echo "already scheduled: $1"
  else
    { crontab -l 2>/dev/null || true; echo "$1 $2"; } | crontab -
    echo "scheduled: $1"
  fi
}

main() {
  add_cron "0 8 * * * $BIN/explain-heartbeat" "$TAG"
}

main "$@"
