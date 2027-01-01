// M-SQL.3 — a .sql file joins the project: what runs it (a hop and an
// entry) and the functions other .sql files define (a link). A .sql path is
// RUN only where something that runs SQL is handed it.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { nodeScriptRefs } from "../scripts/frontends/script_refs.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const out = buildPolyglotEnvelope(join(ROOT, "test", "fixtures", "sql", "shop_schema"), {});
const env = out.envelope ?? out;
const crossings = buildCrossingIndex(env);
const entry = (id) => env.entryPoints.find((e) => e.id === id);

test("a .sql path is a run only where something that runs SQL is handed it", () => {
  const refs = (node) => nodeScriptRefs({ id: "module/x", ...node }).map((r) => r.suffix);
  assert.deepEqual(refs({ type: "call", funcName: "psql", args: ['"$DATABASE_URL"', "-f", "db/x.sql"] }), ["db/x.sql"]);
  assert.deepEqual(refs({ type: "call", funcName: "psql", args: ['"$DATABASE_URL"'], inputFrom: "db/x.sql" }), ["db/x.sql"], "fed on stdin");
  assert.deepEqual(refs({ type: "call", funcName: "conn.executescript", args: ['open("db/x.sql").read()'] }), ["db/x.sql"]);
  assert.deepEqual(refs({ type: "import", names: ["views.sql"] }), ["views.sql"], "psql's \\i");
  assert.deepEqual(refs({ type: "call", funcName: "open", args: ['"db/x.sql"'] }), [], "opened is read");
  assert.deepEqual(refs({ type: "assignment", name: "REPORT", preview: 'Path("db/report.sql")', args: ['"db/report.sql"'] }), [], "named is not run");
  assert.deepEqual(refs({ type: "call", funcName: "cp", args: ["db/x.sql", "backup/"] }), [], "copied is not run");
});

test("what migrate.sh runs: an entry and a hop for each file, by -f and by <", () => {
  for (const f of ["db/migrations/001_init.sql", "db/migrations/002_lines.sql", "db/migrations/003_functions.sql", "db/seed.sql"]) {
    const e = entry(`${f}:module`);
    assert.ok(e, f);
    assert.equal(e.framework, "command");
    assert.equal(e.metadata.invokedFrom[0].file, "scripts/migrate.sh");
  }
  const hops = (crossings.byThread["scripts/migrate.sh:module"] ?? []).filter((c) => c.kind === "command");
  assert.deepEqual(hops.map((c) => [c.callee, c.path, c.targets.map((t) => t.entryPointId)]), [
    ["psql", "db/migrations/001_init.sql", ["db/migrations/001_init.sql:module"]],
    ["psql", "db/migrations/002_lines.sql", ["db/migrations/002_lines.sql:module"]],
    ["psql", "db/migrations/003_functions.sql", ["db/migrations/003_functions.sql:module"]],
    ["psql", "db/seed.sql", ["db/seed.sql:module"]],
  ]);
});

test("a seed file's \\i runs the view file; Python runs the down migration; a query read as text is not run", () => {
  const inc = (crossings.byThread["db/seed.sql:module"] ?? []).find((c) => c.kind === "command");
  assert.equal(inc?.callee, "\\i");
  assert.deepEqual(inc.targets.map((t) => t.entryPointId), ["db/views.sql:module"]);
  assert.equal(entry("db/migrations/001_init.down.sql:module")?.metadata.invokedFrom[0].file, "app/admin.py");
  assert.equal(entry("db/report.sql:module"), undefined, "Path(\"db/report.sql\").read_text() reads it");
  assert.ok(env.files["db/report.sql"], "and it is still read as SQL");
});

test("a function another .sql file defines links to the definition that runs: the replacement, never an overload", () => {
  const edges = env.files["db/seed.sql"].edges.filter((e) => e.type === "reference");
  assert.deepEqual(edges.map((e) => [e.source, e.targetFile, e.target]), [
    ["module/update_orders.call/order_total.call", "db/migrations/003_functions.sql", "module/order_total.fn@1"],
  ]);
  // `label` has two argument lists: nothing links it
  assert.ok(!edges.some((e) => e.source.endsWith("/label.call")));
});
