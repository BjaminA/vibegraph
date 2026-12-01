#!/usr/bin/env bash
# Drop controllers whose company has closed.
set -euo pipefail
psql "$DATABASE_URL" -c "delete from md.psc where closed = true"
