#!/usr/bin/env bash
# Applies the migrations in order, then the seed data.
set -euo pipefail
psql "$DATABASE_URL" -f db/migrations/001_init.sql
psql "$DATABASE_URL" -f db/migrations/002_lines.sql
psql "$DATABASE_URL" < db/migrations/003_functions.sql
psql "$DATABASE_URL" -f db/seed.sql
