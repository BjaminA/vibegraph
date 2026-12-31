tls_file() {
  echo "$TLS_DIR/$1.pem"
}

# Whole days before a domain's certificate runs out; 0 when there is none.
tls_days_left() {
  local file ends
  file="$(tls_file "$1")"
  [ -f "$file" ] || { echo 0; return; }
  ends="$(openssl x509 -enddate -noout -in "$file" | cut -d= -f2)"
  echo $(( ($(date -d "$ends" +%s) - $(date +%s)) / 86400 ))
}
