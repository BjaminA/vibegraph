# Sends one line to whoever is on call.
alert() {
  local text="$1"
  curl --silent --show-error --max-time 10 --data-urlencode "host=$(hostname)" --data-urlencode "text=$text" "$ALERT_URL" \
    || say "could not send: $text"
}
