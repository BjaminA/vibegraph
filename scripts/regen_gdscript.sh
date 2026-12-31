#!/usr/bin/env bash
# Regenerate the GDScript frontend's committed snapshots, from the CLI's own
# pipeline (regen_polyglot), so parse, link, discover and extract are all in it:
#   lantern_demo.ir.json       the linked IR of every GDScript file
#   lantern_demo.threads.json  the entry points and their threads
# Never hand-edit (vibegraph-fixtures contract).
set -euo pipefail
cd "$(dirname "$0")/.."
FIXTURE=test/fixtures/gdscript/lantern_demo
node --experimental-strip-types --no-warnings scripts/regen_gdscript.mjs "$FIXTURE"
node scripts/validate_ir.mjs "$FIXTURE.ir.json"
