// M-SQL.2 — the SQL frontend: snapshot + the rules a .sql file is read by.
// Regen: scripts/regen_sql.sh; never hand-edit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { linkFiles } from "../scripts/frontends/sql/link_sql.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FRONTEND = join(ROOT, "scripts", "frontends", "sql", "parse_sql.mjs");
const FIXTURE = join(ROOT, "test", "fixtures", "sql", "shop_schema");
const SNAPSHOT = join(FIXTURE, "shop_schema.ir.json");
const FILES = ["db/migrations/001_init.sql", "db/migrations/001_init.down.sql", "db/migrations/002_lines.sql", "db/migrations/003_functions.sql", "db/views.sql", "db/seed.sql", "db/report.sql"];

function parseAll() {
  const r = spawnSync(process.execPath, [FRONTEND, "--batch"], { input: FILES.map((f) => `${f}\t${f}`).join("\n") + "\n", encoding: "utf-8", cwd: FIXTURE });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  return { files: linkFiles(out.files), errors: out.errors };
}
const { files, errors } = parseAll();
const node = (file, id) => files[file].nodes.find((n) => n.id === id);
const facts = (file, id) => node(file, id)?.sql?.statements?.[0];

test("snapshot: the parsed fixture equals the committed one, and validates at IR 2.0", () => {
  assert.deepEqual(files, JSON.parse(readFileSync(SNAPSHOT, "utf-8")), "regenerate with scripts/regen_sql.sh");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(JSON.parse(readFileSync(join(ROOT, "schemas", "ir.schema.json"), "utf-8")));
  for (const [f, ir] of Object.entries(files)) {
    assert.equal(ir.language, "sql");
    assert.ok(validate(ir), `${f}: ${JSON.stringify(validate.errors?.slice(0, 2))}`);
  }
});

test("every statement is a db call named by verb and target, with its op and its dissection", () => {
  const f = "db/migrations/001_init.sql";
  assert.deepEqual(files[f].nodes.map((n) => n.id), [
    "module/begin.call", "module/create_table_customers.call", "module/create_table_orders.call", "module/create_index_orders.call", "module/commit.call",
  ]);
  for (const n of files[f].nodes) assert.equal(n.effectKind, "db", n.id);
  assert.equal(node(f, "module/create_table_orders.call").effectOp, "write");
  assert.deepEqual(facts(f, "module/create_table_orders.call").ddl.columns.find((c) => c.name === "customer_id"),
    { name: "customer_id", type: "int", notNull: true, references: { table: "customers", column: "id" } });
  assert.deepEqual(facts(f, "module/create_index_orders.call").ddl, { action: "create", kind: "index", name: "orders_by_customer", on: "orders", columns: ["customer_id", "status"] });
  assert.equal(node("db/migrations/001_init.down.sql", "module/drop_table_orders.call").effectOp, "delete");
  const alter = facts("db/migrations/002_lines.sql", "module/alter_table_orders.call");
  assert.deepEqual(alter.ddl.adds, [{ name: "total", type: "numeric" }]);
  assert.deepEqual(facts("db/migrations/002_lines.sql", "module/create_table_order_lines.call").ddl.foreignKeys, [{ columns: ["order_id"], table: "orders", references: ["id"] }]);
  const view = facts("db/views.sql", "module/create_view_order_summary.call");
  assert.deepEqual(view.reads.map((r) => r.table).sort(), ["customers", "orders"]);
  assert.deepEqual(view.joins, [{ left: "customers.id", right: "orders.customer_id" }]);
});

test("functions: a LANGUAGE sql body's statements are children; plpgsql is said unread and counted; a replacement links, an overload does not", () => {
  const f = "db/migrations/003_functions.sql";
  const fn = node(f, "module/order_total.fn");
  assert.equal(fn.type, "function_def");
  assert.deepEqual(fn.params, ["o_id INT"]);
  assert.equal(fn.docstring, "An order's total, from its lines.");
  const body = facts(f, "module/order_total.fn/select_order_lines.call");
  assert.deepEqual(body.reads, [{ table: "order_lines", columns: ["amount", "order_id"] }], "the parameter o_id is not a column");
  assert.deepEqual(body.filters, ["order_lines.order_id"]);
  assert.ok(node(f, "module/order_total.fn@1"), "the CREATE OR REPLACE is its own node");
  assert.equal(node(f, "module/touch.fn").sql.statements[0].ddl.bodyRead, false);
  assert.match(files[f].degraded.note, /could not read 1 construct/);
  assert.ok(errors[f] && files[f], "a partial file keeps its IR");
  // the trigger names its function: a reference, not a call
  assert.ok(files[f].edges.some((e) => e.type === "reference" && e.source === "module/create_trigger_orders_touch.call" && e.target === "module/touch.fn"));
  assert.ok(node(f, "module/label.fn") && node(f, "module/label.fn@1"), "two overloads, two ids");
});

test("a seed file: \\i is an import, nested calls are minted (built-ins are not), a DO block is said unread", () => {
  const f = "db/seed.sql";
  assert.deepEqual(node(f, "module/views_sql.import").names, ["views.sql"]);
  const upd = node(f, "module/update_orders.call");
  assert.equal(upd.nestsInnerCalls, true);
  assert.deepEqual(upd.sql.statements[0].writes, [{ table: "orders", columns: ["total"] }]);
  assert.deepEqual(upd.sql.statements[0].reads, [{ table: "orders", columns: ["id", "status"] }]);
  const inner = node(f, "module/update_orders.call/order_total.call");
  assert.equal(inner.nested, true);
  assert.equal(inner.funcName, "order_total");
  assert.equal(files[f].nodes.some((n) => n.funcName === "count"), false, "count is SQL's own");
  assert.deepEqual(facts(f, "module/select_orders.call").reads, [{ table: "orders", columns: ["id"] }], "count(*) reads no column");
  const doBlock = node(f, "module/do.call");
  assert.equal(doBlock.nestsInnerCalls && !doBlock.nestExtracted, true);
});

test("a file over the size cap is listed, not parsed, and says why", () => {
  const dir = mkdtempSync(join(tmpdir(), "vg-sql-"));
  try {
    const big = join(dir, "dump.sql");
    writeFileSync(big, "INSERT INTO t VALUES (1);\n".repeat(90_000));
    const r = spawnSync(process.execPath, [FRONTEND, big], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    const ir = JSON.parse(r.stdout);
    assert.deepEqual(ir.nodes, []);
    assert.match(ir.degraded.note, /over the SQL frontend's 2000000-byte cap/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
