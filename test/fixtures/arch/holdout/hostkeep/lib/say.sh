say() {
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"
}

fail() {
  say "error: $*" >&2
  exit 1
}
