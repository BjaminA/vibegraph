#!/usr/bin/env bash
# Fetch one filed document.
set -euo pipefail
DOC_BASE="https://docs.example.com"
curl -s "${DOC_BASE}/document/$1"
