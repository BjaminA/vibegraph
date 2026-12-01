#!/usr/bin/env bash
# The ops check: one host written out, one held in a variable.
set -euo pipefail

main() {
  curl -s "https://status.example.org/health"
  curl -s -X GET "$API_URL/health"
}

main "$@"
