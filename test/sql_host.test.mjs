// M-SQL.4 — SQL in the five host languages: each frontend keeps the text a
// call is handed WHOLE (not cut at 80), says how the host spelled it and
// where it fills it at run time, and the one reader dissects it where the IR
// is made. Fixture: test/fixtures/sql/host_demo (one file per language).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIX = join(ROOT, "test", "fixtures", "sql", "host_demo");
const FRONT = join(ROOT, "scripts", "frontends");

function parse(file) {
  const py = file.endsWith(".py");
  const bin = py ? "python3" : process.execPath;
  const script = py ? join(ROOT, "scripts", "parse_cst.py")
    : join(FRONT, { ts: "jsts/parse_jsts.mjs", sh: "bash/parse_bash.mjs", rs: "rust/parse_rust.mjs", cpp: "cpp/parse_cpp.mjs" }[file.split(".").pop()]);
  const r = spawnSync(bin, [script, join(FIX, file)], { encoding: "utf-8", cwd: ROOT, env: { ...process.env, PYTHONPATH: join(ROOT, ".pydeps") } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const withSql = (ir) => ir.nodes.filter((n) => n.sql);
const st = (n) => n.sql.statements[0];

test("Python: a literal, an f-string, the % operator, a + splice, a driver's wrapper, a bound text", () => {
  const ir = parse("store.py");
  const by = (id) => ir.nodes.find((n) => n.id === id);
  // a bound statement longer than any preview, kept whole and read, not run here
  const bound = by("module/LIST_ORDERS.assign");
  assert.ok(bound.sql.text.length > 80);
  assert.deepEqual(st(bound).reads.map((r) => r.table), ["orders", "customers"]);
  assert.deepEqual(st(bound).joins, [{ left: "customers.id", right: "orders.customer_id" }]);
  assert.equal(bound.effectKind, undefined, "a bound text is not run where it is written");
  const add = by("module/add_order.fn/conn_execute.call");
  assert.equal(add.effectOp, "write");
  assert.deepEqual(st(add).placeholders, { style: "?", count: 2 });
  const fs = by("module/drop_sessions.fn/cur_execute.call");
  assert.equal(fs.sql.form, "fstring");
  assert.deepEqual(st(fs).holes, [{ expr: "user_id", at: "value" }]);
  assert.equal(fs.effectKind, "db", "a runner's name and a parsed statement, both");
  assert.equal(fs.effectOp, "delete");
  const pct = by("module/rename.fn/cur_execute.call");
  assert.equal(pct.sql.form, "percent", "the % operator fills it: holes, not placeholders");
  assert.equal(st(pct).placeholders, undefined);
  const splice = by("module/row_of.fn/cur_execute.call");
  assert.equal(splice.sql.form, "concat");
  assert.deepEqual(st(splice).holes, [{ expr: "table", at: "table" }], "a table named at run time");
  assert.deepEqual(st(splice).placeholders, { style: "%s", count: 1 }, "the driver's %s stays a placeholder");
  const orm = by("module/find_user.fn/return@0");
  assert.equal(orm.sql.on, "session.execute");
  assert.deepEqual(st(orm).placeholders, { style: ":name", count: 1, names: ["uid"] });
  assert.ok(!ir.nodes.some((n) => n.sql && /Update failed/.test(n.sql.text)), "prose is not SQL");
});

test("TypeScript: a long literal kept whole, a template hole, a prepared chain, a tagged template's bound parameter", () => {
  const ir = parse("store.ts");
  const audit = withSql(ir).find((n) => /audit_log/.test(n.sql.text));
  assert.ok(audit.sql.text.length > 80, "the IR's args are cut at 80; the SQL is not");
  assert.equal(audit.args[0].length, 80);
  assert.deepEqual(st(audit).writes, [{ table: "audit_log", columns: ["actor", "action", "created_at"] }]);
  assert.deepEqual(st(audit).returning, ["id"]);
  assert.equal(audit.effectOp, "write");
  const drop = withSql(ir).find((n) => /sessions/.test(n.sql.text));
  assert.equal(drop.sql.form, "template");
  assert.deepEqual(st(drop).holes, [{ expr: "id", at: "value" }]);
  const prep = withSql(ir).find((n) => n.sql.on === "db.prepare");
  assert.deepEqual(st(prep).reads, [{ table: "users", columns: ["id", "email"] }]);
  const tag = withSql(ir).find((n) => n.sql.form === "tagged");
  assert.deepEqual(st(tag).placeholders, { style: "bound", count: 1 }, "a tag binds its holes");
  assert.equal(st(tag).holes, undefined);
  assert.ok(!withSql(ir).some((n) => /insert returned nothing/.test(n.sql.text)));
});

test("bash: psql's -c word and a here-document, with the shell's expansions as holes", () => {
  const ir = parse("ops.sh");
  const calls = withSql(ir);
  assert.deepEqual(calls.map((n) => [n.funcName, st(n).verb, n.effectOp]), [["psql", "delete", "delete"], ["psql", "update", "write"], ["psql", "insert", "write"]]);
  assert.equal(calls[1].sql.form, "template");
  assert.deepEqual(st(calls[2]).holes, [{ expr: "JOB_ID", at: "value" }], "the here-document's $JOB_ID");
  assert.ok(!ir.nodes.some((n) => n.funcName === "echo" && n.sql));
});

test("Rust and C++: rusqlite's ?1, sqlx's query! read through its chain, sqlite3_exec", () => {
  const rs = parse("store.rs");
  const save = withSql(rs).find((n) => /UPDATE/.test(n.sql.text));
  assert.deepEqual(st(save).placeholders, { style: "?n", count: 2 });
  assert.equal(save.sql.statements.length, 1, "?2 is a placeholder, not a second statement");
  const load = withSql(rs).find((n) => n.sql.on);
  assert.match(load.sql.on, /query$/);
  assert.equal(load.effectKind, "db");
  assert.equal(load.effectOp, "read");
  const cpp = parse("store.cpp");
  const [create, upsert] = withSql(cpp);
  assert.equal(st(create).ddl.kind, "table");
  assert.deepEqual(st(upsert).upsert, { action: "replace" });
});

test("Python's pre-gate is the same as the Node one, on the shared vectors", () => {
  const { vectors } = JSON.parse(readFileSync(join(ROOT, "test", "fixtures", "sql", "vectors.json"), "utf-8"));
  const r = spawnSync("python3", ["-c", [
    "import json, sys",
    "from sql_text import looks_like_sql",
    "vs = json.load(sys.stdin)",
    "print(json.dumps([looks_like_sql(v['text'], bool(v.get('runner'))) for v in vs]))",
  ].join("\n")], { input: JSON.stringify(vectors), encoding: "utf-8", cwd: ROOT, env: { ...process.env, PYTHONPATH: `${join(ROOT, "scripts")}:${join(ROOT, ".pydeps")}` } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), vectors.map((v) => v.pre));
});
