// M-SQL.6 — the project's SQL schema from its DDL facts, what the code uses
// that the DDL lacks, and the tables on the Data lens.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildSqlSchema, schemaFindings } from "../src/server/sql_schema.ts";
import { dataZonesForProject } from "../src/server/data_zones.ts";
import { dataLens } from "../src/server/data_lens.ts";
import { formatDataZonesMd } from "../scripts/cli/data_zones.mjs";

const SHOP = "test/fixtures/sql/shop_schema";
const env = buildPolyglotEnvelope(SHOP, {}).envelope;

test("the schema: migrations applied in order, ALTER on what came before, undo files left out", () => {
  const s = buildSqlSchema(env.files);
  assert.deepEqual(s.tables.map((t) => t.name), ["customers", "order_lines", "orders"]);
  const orders = s.tables.find((t) => t.name === "orders");
  assert.deepEqual(orders.columns.map((c) => c.name), ["id", "customer_id", "status", "created_at", "total", "updated_at"]);
  assert.deepEqual(orders.columns.find((c) => c.name === "customer_id").references, { table: "customers", column: "id" });
  assert.equal(orders.at, "db/migrations/001_init.sql:11");
  assert.deepEqual(orders.altered.map((a) => a.what), ["adds total", "adds updated_at"]);
  assert.deepEqual(orders.indexes.map((i) => [i.name, i.columns]), [["orders_by_customer", ["customer_id", "status"]]]);
  assert.deepEqual(s.tables.find((t) => t.name === "order_lines").foreignKeys, [{ columns: ["order_id"], table: "orders", references: ["id"] }]);
  assert.deepEqual(s.views.map((v) => [v.name, v.reads.sort()]), [["order_summary", ["customers", "orders"]]]);
  assert.deepEqual(s.skipped.map((x) => x.file), ["db/migrations/001_init.down.sql"]);
});

test("what the code uses that the DDL lacks: a table nothing defines, a column its table does not have", () => {
  const z = dataZonesForProject(SHOP, env);
  const schema = z.findings.filter((f) => f.kind.startsWith("schema-")).map((f) => [f.kind, f.zone, f.severity, f.file]);
  assert.deepEqual(schema, [
    ["schema-table", "sessions", "review", "app/admin.py"],
    ["schema-column", "orders", "review", "app/admin.py"],
  ]);
  assert.match(z.findings.find((f) => f.kind === "schema-column").title, /`orders\.discount` is read by the code/);
  const md = formatDataZonesMd(z);
  assert.match(md, /## SQL schema \(3 table\(s\), 1 view\(s\), from `db`, `db\/migrations`\)/);
  assert.match(md, /`orders` \(`db\/migrations\/001_init\.sql:11`, altered 2×\): id serial key; customer_id int not null → customers\.id/);
  assert.match(md, /left out: `db\/migrations\/001_init\.down\.sql`/);
});

test("an ORM that writes its own migrations: no schema finding, and the limit says why", () => {
  const dir = mkdtempSync(join(tmpdir(), "vg-orm-"));
  try {
    cpSync(SHOP, dir, { recursive: true });
    writeFileSync(join(dir, "alembic.ini"), "[alembic]\nscript_location = alembic\n");
    const z = dataZonesForProject(dir, env);
    assert.equal(z.orm, "alembic");
    assert.equal(z.findings.filter((f) => f.kind.startsWith("schema-")).length, 0);
    assert.ok(z.limits.some((l) => /alembic writes this project's migrations/.test(l)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the Data lens draws each table: columns as fields, the code's readers and writers, foreign keys as references", () => {
  const lens = dataLens(SHOP, env);
  const tables = lens.boxes.filter((b) => b.kind === "table");
  assert.deepEqual(tables.map((b) => b.label), ["customers", "order_lines", "orders"]);
  const orders = tables.find((b) => b.label === "orders");
  assert.deepEqual(orders.sql, { at: "db/migrations/001_init.sql:11", from: "migration" });
  assert.equal(orders.fields.find((f) => f.key === "id").primary, true);
  assert.equal(orders.fields.find((f) => f.key === "customer_id").ref, "data:sql:customers");
  assert.deepEqual(orders.readBy, ["discounts (app/admin.py)"], "the migrations' own statements are not readers");
  assert.deepEqual(orders.threads.read, ["app/admin.py:main"]);
  const lines = tables.find((b) => b.label === "order_lines");
  assert.deepEqual(lines.fields.find((f) => f.key === "amount").readIn, ["order_total"], "read in the function the migration defines");
  assert.deepEqual(lens.references.filter((r) => r.how === "fk").map((r) => [r.from, r.to, r.field]).sort(), [
    ["data:sql:order_lines", "data:sql:orders", "order_id"],
    ["data:sql:orders", "data:sql:customers", "customer_id"],
  ]);
});

// M-SQL.8: each of these fired falsely on a public SQLite project.
test("what is never a finding: the database's own tables and row columns, its default prefix, FTS5's command form, a test's tables", () => {
  const ddl = (name, columns) => ({ verb: "create table", ddl: { action: "create", kind: "table", name, columns: columns.map((c) => ({ name: c })) } });
  const files = {
    "db/schema.sql": { language: "sql", nodes: [{ id: "a", line: 1, sql: { statements: [ddl("kinds", ["name"]), ddl("docs_fts", ["body"])] } }] },
    "tests/test_store.py": { language: "python", nodes: [{ id: "b", line: 3, sql: { statements: [ddl("scratch", ["x"])] } }] },
  };
  const schema = buildSqlSchema(files);
  assert.deepEqual(schema.tables.map((t) => t.name), ["docs_fts", "kinds"], "a test's scratch table is not the schema");
  const op = (table, columns, extra = {}) => ({ op: "read", table, columns, file: "src/store.ts", line: 1, fn: "q", nodeId: "n", verb: "select", parsed: true, ...extra });
  const findings = schemaFindings(schema, [
    op("sqlite_master", ["name", "sql"]),
    op("main.kinds", ["rowid", "name"]),
    op("docs_fts", ["docs_fts"], { op: "write", verb: "insert" }),
    op("scratch", ["x"], { file: "tests/test_store.py" }),
    op("kinds", ["colour"]),
    op("missing", ["id"]),
  ], null);
  assert.deepEqual(findings.map((f) => [f.kind, f.zone, f.title.match(/`([^`]+)`/)[1]]), [
    ["schema-column", "kinds", "kinds.colour"],
    ["schema-table", "missing", "missing"],
  ], "only the two real gaps");
});

// M-SQL.8, from a private project: two databases each created `accounts`, and
// a query against the second was checked against the first one's columns.
test("a schema per database: one table name in two stores, findings only where a query goes to a database the DDL defines", () => {
  const TWO = "test/fixtures/sql/two_dbs";
  const two = buildPolyglotEnvelope(TWO, {}).envelope;
  const z = dataZonesForProject(TWO, two);
  assert.deepEqual(z.schema.tables.map((t) => [t.name, t.database, t.columns.map((c) => c.name)]), [
    ["accounts", "@app-db", ["id", "name"]],
    ["accounts", "@billing-db", ["id", "name", "balance"]],
    ["ledger", "@billing-db", ["id", "amount", "settled_at"]],
    ["ledger", "a database the code does not name", ["id", "amount"]],
  ], "each CREATE kept for the database the call that runs it goes to; a known store is never merged into an unknown one");
  assert.deepEqual(z.findings.filter((f) => f.kind.startsWith("schema-")).map((f) => [f.kind, f.title.match(/`([^`]+)`/)[1]]), [
    ["schema-column", "accounts.nickname"],
    ["schema-table", "orders"],
  ], "billing's balance and settled_at are billing's; geo.areas is a schema the DDL never names; reports/ reads a database nothing defines");
  assert.match(z.findings.find((f) => f.kind === "schema-column").evidence[1], /\(@app-db\) with id, name$/);
  const lens = dataLens(TWO, two);
  assert.deepEqual(lens.boxes.filter((b) => b.kind === "table").map((b) => [b.id, b.label, b.readBy]), [
    ["data:sql:accounts@app-db", "accounts (@app-db)", ["nicknameOf (app/accounts.ts)"]],
    ["data:sql:accounts@billing-db", "accounts (@billing-db)", ["balanceOf (app/accounts.ts)"]],
    ["data:sql:ledger@billing-db", "ledger (@billing-db)", ["settledAt (app/accounts.ts)"]],
    ["data:sql:ledger@a-database-the-code-does-not-name", "ledger (a database the code does not name)", []],
  ], "a query is drawn on its own database's table");
  assert.match(formatDataZonesMd(z), /- `accounts` in @billing-db \(`app\/schema\.ts:6`, created by the code\): id text key; name text; balance integer/);
});
