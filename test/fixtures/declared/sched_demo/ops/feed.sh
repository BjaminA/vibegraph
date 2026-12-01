#!/usr/bin/env bash
# The feed, every quarter hour in market hours.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 jobs/feed.py
