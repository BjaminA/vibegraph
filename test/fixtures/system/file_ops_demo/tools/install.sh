#!/usr/bin/env bash
# Puts the daily job where the scheduler looks for it.
set -euo pipefail
cp "tools/job.py" "$HOME/daily/job.py"
ls "$HOME/daily"
