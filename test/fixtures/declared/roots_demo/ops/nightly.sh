#!/usr/bin/env bash
# The nightly check: run from the project root with labs/ on the search path.
set -euo pipefail
cd "$(dirname "$0")/.."
PYTHONPATH=labs python3 checks/check.py
