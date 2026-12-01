#!/usr/bin/env bash
# Serve the built dashboard to this machine.
set -euo pipefail
cd "$(dirname "$0")"
python3 -m http.server --bind 127.0.0.1 8050
