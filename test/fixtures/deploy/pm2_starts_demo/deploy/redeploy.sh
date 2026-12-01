#!/usr/bin/env bash
# Restarts the ops worker on the host, from the deployed copy.
set -euo pipefail
cd /srv/app/ops
pm2 startOrReload process.json
