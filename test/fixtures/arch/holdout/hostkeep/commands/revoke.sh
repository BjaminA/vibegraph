#!/usr/bin/env bash
# revoke <user>: ends a person's sessions and removes their keys.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/people.sh"

user="${1:?who?}"
rm -f "$(person_file "$user")"
usermod --lock "$user"
pkill -KILL -u "$user" || true
note_change "revoked $user"
say "$user is locked out"
