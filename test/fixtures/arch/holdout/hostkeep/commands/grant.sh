#!/usr/bin/env bash
# grant <user> <key file>: lets a person sign in to this host.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$HERE/../lib/settings.sh"
source "$HERE/../lib/say.sh"
source "$HERE/../lib/people.sh"

user="${1:?who?}"
key="${2:?which key file?}"
ssh-keygen -l -f "$key" > /dev/null || fail "$key is not a public key"

id "$user" > /dev/null 2>&1 || useradd --create-home --shell /bin/bash "$user"
cat "$key" >> "$(person_file "$user")"
note_change "granted $user"
say "$user can sign in"
