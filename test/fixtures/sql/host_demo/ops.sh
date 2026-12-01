#!/usr/bin/env bash
# Nightly housekeeping against the shop database.
set -euo pipefail
psql "$DATABASE_URL" -c "DELETE FROM sessions WHERE expires_at < now()"
psql "$DATABASE_URL" -c "UPDATE jobs SET state = 'queued' WHERE id = $JOB_ID"
psql "$DATABASE_URL" <<SQL
INSERT INTO runs (job, finished_at) VALUES ($JOB_ID, now());
SQL
echo "Update finished"
