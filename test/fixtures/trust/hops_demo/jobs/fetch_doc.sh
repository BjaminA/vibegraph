#!/usr/bin/env bash
# Fetches a document by the URL it is given.
set -euo pipefail
DOC_URL="$1"
curl -s -L -o "/tmp/doc.pdf" "$DOC_URL"
