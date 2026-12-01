// M-SQL.2 — threads through .sql files: the snapshot, and what a seed
// file's thread says. Regen: scripts/regen_sql.sh; never hand-edit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test", "fixtures", "sql", "shop_schema");
const files = JSON.parse(readFileSync(join(FIXTURE, "shop_schema.ir.json"), "utf-8"));
const SEEDS = [
  { seedFile: "db/seed.sql", seedId: "module", entryPointId: "db/seed.sql:module" },
  { seedFile: "db/migrations/003_functions.sql", seedId: "module/order_total.fn@1", entryPointId: "db/migrations/003_functions.sql:order_total" },
];

function extract() {
  const r = spawnSync("python3", [join(ROOT, "scripts", "extract_thread.py"), "--batch-seeds"], {
    input: JSON.stringify({ files, seeds: SEEDS }), encoding: "utf-8", cwd: ROOT, env: { ...process.env, PYTHONPATH: join(ROOT, ".pydeps") },
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const threads = extract();
const byEntry = (id) => threads.threads.find((t) => t.entryPointId === id) ?? null;

test("snapshot: the threads equal the committed ones", () => {
  assert.deepEqual(threads, JSON.parse(readFileSync(join(FIXTURE, "shop_schema.thread.json"), "utf-8")), "regenerate with scripts/regen_sql.sh");
});

test("a seed file's thread: its statements are db effects; a function the project overloads is a gap, not a guess", () => {
  const t = byEntry("db/seed.sql:module");
  assert.ok(t, "the seed file's thread");
  const kinds = Object.fromEntries(t.nodes.filter((n) => n.kind !== "seed").map((n) => [n.label, n.kind]));
  for (const s of ["insert customers", "insert orders", "update orders", "select orders", "do"]) assert.equal(kinds[s], "external", s);
  for (const n of t.nodes.filter((n) => ["insert customers", "update orders"].includes(n.label))) assert.equal(n.effectKind, "db");
  // a DO block's body is not read: the thread says the path is incomplete there
  assert.equal(t.nodes.find((n) => n.label === "do").nestExtracted, false);
  // label is defined twice with different arguments: which runs is the argument's type
  assert.equal(kinds.label, "unresolved");
  // order_total is defined in another file and replaced there: the thread
  // steps into the replacement's body (link_sql.mjs)
  assert.equal(kinds.order_total, "step");
  assert.ok(t.nodes.some((n) => n.kind === "external" && n.label === "select order_lines"), "the body's statement");
  assert.ok(t.filesReached.includes("db/migrations/003_functions.sql"));
});

test("a function's thread walks its body's statement", () => {
  const t = byEntry("db/migrations/003_functions.sql:order_total");
  assert.ok(t);
  assert.deepEqual(t.nodes.filter((n) => n.kind !== "seed").map((n) => [n.kind, n.label]), [["external", "select order_lines"]]);
});
