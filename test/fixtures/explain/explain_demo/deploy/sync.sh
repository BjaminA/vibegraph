#!/usr/bin/env bash
# Runs the classifier over the new records.
set -euo pipefail
python3 app/cli.py sync
