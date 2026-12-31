# retry <times> <command...>: waits a little longer after each failure.
retry() {
  local times="$1" n
  shift
  for (( n = 1; n <= times; n++ )); do
    "$@" && return 0
    sleep $(( n * 5 ))
  done
  return 1
}
