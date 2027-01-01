// M-SQL.5 — what reads the SQL facts: the zones (tables with columns, a .sql
// file's own statements apart), the dataflow sink (a SQL text's holes, whole),
// an SDK call's effect (what its statements do, not its method's name) and
// the thread contract's boundary line.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { deriveSqlZones } from "../src/server/sql_zones.ts";
import { computeDataflow } from "../src/server/dataflow.ts";
import { sqlEffectOf } from "../src/shared/sdk_verbs.ts";
import { threadContexts } from "../scripts/thread_context.mjs";
import { formatContractBlock } from "../src/server/thread_contract.ts";

const SHOP = "test/fixtures/sql/shop_schema";
const env = buildPolyglotEnvelope(SHOP, {}).envelope;

test("zones from the facts: columns per table; a .sql file's own statements listed apart, its functions' bodies counted", () => {
  const { zones } = deriveSqlZones(env.files);
  const z = Object.fromEntries(zones.map((x) => [x.table, x]));
  // the migrations create and fill orders; no code writes it, and none is called a writer
  assert.deepEqual(z.orders.writers, []);
  assert.ok(z.orders.migrations.some((o) => o.verb === "create table" && o.file === "db/migrations/001_init.sql"));
  assert.ok(z.orders.migrations.some((o) => o.verb === "update" && o.file === "db/seed.sql" && o.columns?.includes("total")));
  // order_total's body runs when the function is called: a reader, by the function
  assert.deepEqual(z.order_lines.readers.map((o) => [o.file, o.fn, o.columns]), [
    ["db/migrations/003_functions.sql", "order_total", ["amount", "order_id"]],
    ["db/migrations/003_functions.sql", "order_total", ["amount", "order_id"]],
  ]);
  // Python's f-string DELETE: a writer, read by the SQL reader
  assert.deepEqual(z.sessions.writers.map((o) => [o.file, o.fn, o.verb, o.parsed]), [["app/admin.py", "purge", "delete", true]]);
  assert.equal(z.sessions.readers.length, 0, "a statement that writes a table is not also its reader");
});

test("dataflow: a value spliced into SQL past the 80th character is found; a placeholder is not a splice", () => {
  const dir = mkdtempSync(join(tmpdir(), "vg-sqlflow-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", dependencies: { express: "4", pg: "8" } }));
    writeFileSync(join(dir, "src", "server.ts"), [
      'import express from "express";',
      'import { Pool } from "pg";',
      "const pool = new Pool();",
      "const app = express();",
      'app.get("/search", async (req, res) => {',
      "  const rows = await pool.query(`SELECT id, name, email, created_at, updated_at, status FROM customers WHERE name = '${req.query.name}'`);",
      "  res.json(rows);",
      "});",
      'app.get("/safe", async (req, res) => {',
      '  const rows = await pool.query("SELECT id, name, email, created_at, updated_at, status FROM customers WHERE name = $1", [req.query.name]);',
      "  res.json(rows);",
      "});",
      "app.listen(3000);",
      "",
    ].join("\n"));
    const e = buildPolyglotEnvelope(dir, { skipSystem: true }).envelope;
    const node = e.files["src/server.ts"].nodes.find((n) => n.sql?.form === "template");
    assert.ok(node.args[0].length === 80 && !node.args[0].includes("req.query"), "the IR's argument is cut before the splice");
    const sql = computeDataflow(e).findings.filter((f) => f.kind === "sql");
    assert.deepEqual(sql.map((f) => [f.sink.line, f.severity]), [[6, "high"]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an SDK call does what its statements do, whatever its method is called", () => {
  const facts = (op, ddl) => ({ sql: { statements: [{ verb: "x", op, writes: [], reads: [], ...(ddl ? { ddl } : {}) }] } });
  assert.equal(sqlEffectOf(facts("write")), "write", "pool.query(\"INSERT …\")");
  assert.equal(sqlEffectOf(facts("delete")), "write");
  assert.equal(sqlEffectOf(facts("read")), "read");
  assert.equal(sqlEffectOf(facts("write", { kind: "table" })), "admin");
  assert.equal(sqlEffectOf({}), null, "no SQL read: the method's name decides, as before");
});

test("the thread contract says what a SQL boundary does, in one line", () => {
  const ctx = threadContexts(env, SHOP, []);
  const block = formatContractBlock(ctx.byEntry.get("app/admin.py:main").contract);
  assert.match(block, /conn\.execute.*— SQL: delete sessions · read sessions \(user_id\) · interpolated: user_id \(value\)/);
});
