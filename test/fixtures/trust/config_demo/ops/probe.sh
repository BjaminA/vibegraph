#!/usr/bin/env bash
# Probe the server where the environment says it is.
set -euo pipefail
curl -fsS "http://${HOST:-localhost}:${PORT:-3542}/health"
