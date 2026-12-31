# Where things live on the host. Each may be set in the environment.
STATE_DIR="${STATE_DIR:-/var/lib/hostkeep}"
DATABASES="${DATABASES:-shop forum}"
DOMAINS="${DOMAINS:-www.example.org forum.example.org}"
STORE_HOST="${STORE_HOST:-store.example.org}"
KEEP_DAYS="${KEEP_DAYS:-30}"
TLS_DIR="${TLS_DIR:-/etc/hostkeep/tls}"
KEYS_DIR="${KEYS_DIR:-/etc/ssh/people}"
ALERT_URL="${ALERT_URL:-http://localhost:9911/alerts}"

mkdir -p "$STATE_DIR"
