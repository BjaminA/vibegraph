#!/usr/bin/env bash
# M-SQL — regenerate the SQL frontend's committed snapshots:
#   test/fixtures/sql/shop_schema/shop_schema.ir.json      (the .sql files, linked)
#   test/fixtures/sql/shop_schema/shop_schema.thread.json  (seed.sql + a function)
# Never hand-edit (vibegraph-fixtures contract).
#
# Unlike regen_rust.sh a parse error does not stop it: 003_functions.sql
# holds a plpgsql body the grammar cannot read, ON PURPOSE, and its IR says
# so (`degraded`). A file with NO IR still stops it.
set -euo pipefail
cd "$(dirname "$0")/.."

FIXTURE=test/fixtures/sql/shop_schema
OUT="$FIXTURE/shop_schema.ir.json"
THREAD_OUT="$FIXTURE/shop_schema.thread.json"
FILES="db/migrations/001_init.sql db/migrations/001_init.down.sql db/migrations/002_lines.sql db/migrations/003_functions.sql db/views.sql db/seed.sql db/report.sql"

(cd "$FIXTURE" && for f in $FILES; do printf '%s\t%s\n' "$f" "$f"; done \
  | node ../../../../scripts/frontends/sql/parse_sql.mjs --batch) \
  | node -e '
    let raw = "";
    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (c) => (raw += c));
    process.stdin.on("end", () => {
      const { files, errors } = JSON.parse(raw);
      const lost = Object.keys(errors ?? {}).filter((f) => !files[f]);
      if (lost.length) {
        console.error("regen_sql: no IR for:", JSON.stringify(lost.map((f) => [f, errors[f]])));
        process.exit(1);
      }
      process.stdout.write(JSON.stringify({ files }));
    });' \
  | node scripts/frontends/sql/link_sql.mjs \
  | node -e '
    let raw = "";
    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (c) => (raw += c));
    process.stdin.on("end", () => {
      process.stdout.write(JSON.stringify(JSON.parse(raw).files, null, 2) + "\n");
    });' > "$OUT"

node scripts/validate_ir.mjs "$OUT"
echo "regenerated $OUT"

node -e '
  const files = require("./'"$OUT"'");
  process.stdout.write(JSON.stringify({
    files,
    seeds: [
      { seedFile: "db/seed.sql", seedId: "module", entryPointId: "db/seed.sql:module" },
      { seedFile: "db/migrations/003_functions.sql", seedId: "module/order_total.fn@1", entryPointId: "db/migrations/003_functions.sql:order_total" },
    ],
  }));' \
  | PYTHONPATH=.pydeps python3 scripts/extract_thread.py --batch-seeds \
  | node -e '
    let raw = "";
    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (c) => (raw += c));
    process.stdin.on("end", () => {
      process.stdout.write(JSON.stringify(JSON.parse(raw), null, 2) + "\n");
    });' > "$THREAD_OUT"
echo "regenerated $THREAD_OUT"
