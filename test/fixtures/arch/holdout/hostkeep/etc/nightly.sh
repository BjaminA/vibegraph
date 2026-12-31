#!/usr/bin/env bash
# Started by cron at 02:15. Each step runs even when the one before it failed.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/alert.sh"

step() {
  bash "$@" >> "$STATE_DIR/nightly.log" 2>&1 || alert "nightly step failed: $(basename "$1")"
}

step "$HERE/../commands/dump.sh"
step "$HERE/../commands/prune.sh"
step "$HERE/../commands/renew.sh"
step "$HERE/../commands/expiry.sh"
[ "$(date +%u)" != 7 ] || step "$HERE/../commands/rehearse.sh"
