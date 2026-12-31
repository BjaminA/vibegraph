# One file per person, holding the public keys they sign in with.
person_file() {
  case "$1" in
    *[!a-z0-9-]*|"") fail "not a user name: $1" ;;
  esac
  echo "$KEYS_DIR/$1"
}

note_change() {
  echo "$(date -u +%FT%TZ) ${SUDO_USER:-root} $*" >> "$STATE_DIR/people.log"
}
