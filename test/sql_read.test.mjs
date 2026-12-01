// M-SQL.1 — the SQL reader: the grammar it rests on, when a string is SQL,
// and the facts each statement yields (scripts/frontends/sql/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadSqlParser, readSql } from "../scripts/frontends/sql/read_sql.mjs";
import { looksLikeSql } from "../scripts/frontends/sql/gate.mjs";
import { maskSql } from "../scripts/frontends/sql/mask.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GRAMMARS = join(ROOT, "scripts", "frontends", "grammars");
const parser = await loadSqlParser();
const read = (text, holes) => readSql(parser, text, { holes });
const one = (text, holes) => read(text, holes).statements[0];

/** every key of `want` holds in `got` (arrays compared whole) */
function holds(got, want, at = "") {
  for (const [k, v] of Object.entries(want)) {
    if (v && typeof v === "object" && !Array.isArray(v)) holds(got?.[k], v, `${at}.${k}`);
    else assert.deepEqual(got?.[k], v, `${at}.${k}`);
  }
}

test("the grammar WASM is the one its record describes, and its licence ships beside it", () => {
  const record = JSON.parse(readFileSync(join(GRAMMARS, "tree-sitter-sql.json"), "utf8"));
  const wasm = readFileSync(join(GRAMMARS, "tree-sitter-sql.wasm"));
  assert.equal(createHash("sha256").update(wasm).digest("hex"), record.sha256, "rebuild with scripts/gen_sql_grammar.mjs, never by hand");
  assert.equal(wasm.length, record.bytes);
  assert.match(record.cli, /^tree-sitter-cli@0\.26\./, "the CLI line web-tree-sitter is on");
  const notice = readFileSync(join(GRAMMARS, "NOTICE.md"), "utf8");
  for (const g of ["tree-sitter-bash", "tree-sitter-cpp", "tree-sitter-rust", "tree-sitter-typescript", "@derekstride/tree-sitter-sql"]) assert.match(notice, new RegExp(`## ${g.replace("/", "\\/")} `), g);
});

test("when a string is SQL: the pre-gate and the reader, on the shared vectors", () => {
  const { vectors } = JSON.parse(readFileSync(join(ROOT, "test", "fixtures", "sql", "vectors.json"), "utf8"));
  for (const v of vectors) {
    assert.equal(looksLikeSql(v.text, { runner: !!v.runner }), v.pre, `pre-gate: ${v.text}`);
    if (v.pre) assert.equal(read(v.text).accepted, v.sql, `reader: ${v.text}`);
  }
});

test("a select: tables by alias, columns placed, joins, filters; an ambiguous column is not guessed", () => {
  holds(one("SELECT o.id, c.name, total FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.status = $1 AND created_at > $2"), {
    verb: "select", op: "read", writes: [],
    reads: [{ table: "orders", columns: ["id", "customer_id", "status"] }, { table: "customers", columns: ["name", "id"] }],
    joins: [{ left: "customers.id", right: "orders.customer_id" }],
    filters: ["orders.status", "created_at"], unplaced: ["total", "created_at"],
    placeholders: { style: "$n", count: 2 },
  });
  // a CTE is not a table; its columns are placed on it, not left unplaced
  const cte = one("WITH recent AS (SELECT id FROM md.filing WHERE d > now()) SELECT c.* FROM md.company c JOIN recent r ON r.id = c.id");
  assert.deepEqual(cte.reads.map((r) => r.table), ["md.company", "md.filing"]);
  assert.equal(cte.unplaced, undefined);
  assert.deepEqual(cte.joins, [{ left: "r.id", right: "md.company.id" }]);
});

test("writes: insert columns, an upsert's target, update's set and where, delete with USING", () => {
  holds(one("INSERT INTO orders (id, total) VALUES (%s, %(total)s) ON CONFLICT (id) DO UPDATE SET total = excluded.total RETURNING id"), {
    verb: "insert", op: "write", writes: [{ table: "orders", columns: ["id", "total"] }], reads: [],
    upsert: { columns: ["id"], action: "update" }, returning: ["id"],
  });
  holds(one("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)"), { upsert: { action: "replace" }, placeholders: { style: "?", count: 2 } });
  holds(one("UPDATE accounts AS a SET balance = a.balance - :amt, updated_at = now() WHERE a.id = :id"), {
    verb: "update", writes: [{ table: "accounts", columns: ["balance", "updated_at"] }],
    reads: [{ table: "accounts", columns: ["balance", "id"] }], filters: ["accounts.id"],
    placeholders: { style: ":name", count: 2, names: ["amt", "id"] },
  });
  holds(one("DELETE FROM sessions USING users u WHERE u.id = sessions.user_id AND u.banned"), {
    verb: "delete", op: "delete", writes: [{ table: "sessions" }], filters: ["users.id", "sessions.user_id", "users.banned"],
  });
  holds(one("SELECT id FROM jobs WHERE state = 'queued' LIMIT 1 FOR UPDATE SKIP LOCKED"), { locks: true, reads: [{ table: "jobs", columns: ["id", "state"] }] });
});

test("host holes: a value hole, a table named at run time, a tagged template's bound parameter", () => {
  holds(one("SELECT * FROM users WHERE id = {uid}", [{ start: 31, end: 36, expr: "uid" }]), {
    reads: [{ table: "users", columns: ["*", "id"] }], holes: [{ expr: "uid", at: "value" }],
  });
  const t = one("SELECT * FROM ${table} WHERE id = ?", [{ start: 14, end: 22, expr: "table" }]);
  assert.deepEqual(t.reads, []);
  assert.deepEqual(t.holes, [{ expr: "table", at: "table" }]);
  holds(one("SELECT * FROM t WHERE id = ${id}", [{ start: 27, end: 32, expr: "id", param: true }]), { placeholders: { style: "bound", count: 1 } });
  assert.equal(one("SELECT * FROM t WHERE id = ${id}", [{ start: 27, end: 32, expr: "id", param: true }]).holes, undefined);
});

test("DDL: columns with type, key, not-null, default and references; ALTER, index, DROP", () => {
  const s = one("CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id TEXT NOT NULL REFERENCES customers(id), total INT DEFAULT 0, CONSTRAINT fk_t FOREIGN KEY (total) REFERENCES t(k))");
  holds(s, { verb: "create table", op: "write", dialect: ["sqlite"], writes: [{ table: "orders", columns: ["id", "customer_id", "total"] }] });
  assert.deepEqual(s.ddl, {
    action: "create", kind: "table", name: "orders", ifNotExists: true,
    columns: [
      { name: "id", type: "integer", pk: true },
      { name: "customer_id", type: "text", notNull: true, references: { table: "customers", column: "id" } },
      { name: "total", type: "int", default: "0" },
    ],
    foreignKeys: [{ columns: ["total"], table: "t", references: ["k"] }],
  });
  const many = read("ALTER TABLE orders ADD COLUMN note TEXT;\nALTER TABLE orders RENAME COLUMN note TO memo;\nCREATE UNIQUE INDEX idx_o ON orders (customer_id, total);\nDROP TABLE old;").statements;
  assert.deepEqual(many.map((x) => [x.verb, x.op, x.line ?? 0]), [["alter table", "write", 0], ["alter table", "write", 1], ["create index", "write", 2], ["drop table", "delete", 3]]);
  assert.deepEqual(many[0].ddl.adds, [{ name: "note", type: "text" }]);
  assert.deepEqual(many[1].ddl.renames, [{ from: "note", to: "memo" }]);
  holds(many[2].ddl, { kind: "index", on: "orders", columns: ["customer_id", "total"] });
});

test("a statement the grammar cannot read falls back to the text, and says so; a mask never acts inside a string", () => {
  holds(one("COPY orders FROM STDIN WITH CSV"), { read: "text", writes: [{ table: "orders" }] });
  assert.equal(read("COPY orders FROM STDIN WITH CSV").accepted, false, "a text reading is not a parse");
  const { events } = maskSql("SELECT 'insert or replace into x', ':name' FROM t WHERE a = :b");
  assert.deepEqual(events.map((e) => [e.kind, e.style ?? e.value]), [["placeholder", ":name"]]);
  assert.equal(events[0].name, "b");
});

// M-SQL.8, from a public SQLite project: both were read as columns of a table.
test("a select-list alias and a table-valued function's output are not columns of a table", () => {
  const counted = one("SELECT file, count(*) AS cnt FROM nodes GROUP BY file ORDER BY cnt DESC");
  assert.deepEqual(counted.reads, [{ table: "nodes", columns: ["file"] }], "`cnt` is the select's own name");
  assert.equal(counted.unplaced, undefined);
  const each = one("SELECT n.id, value FROM nodes n, json_each(n.meta) WHERE value = 1");
  assert.deepEqual(each.reads, [{ table: "nodes", columns: ["id", "meta"] }], "`value` comes from json_each, not nodes");
  assert.deepEqual(each.unplaced, ["value"]);
});

// M-SQL.8, from a private project: a hole the code fills with SQL of its own
// broke the parse, and the piece after it read as a statement ("limit", "x___").
test("holes the code fills with SQL, row counts and format fields: one statement, every hole said", () => {
  const holesOf = (t, re) => [...t.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length, expr: m[1] }));
  const page = "SELECT id, tag FROM notes WHERE owner = ${uid}${tagClause} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}";
  const r1 = read(page, holesOf(page, /\$\{(\w+)\}/g));
  assert.equal(r1.statements.length, 1);
  holds(r1.statements[0], { verb: "select", reads: [{ table: "notes", columns: ["id", "tag", "owner", "created_at"] }] });
  assert.deepEqual(r1.statements[0].holes.map((h) => h.expr), ["uid", "tagClause", "limit", "offset"], "a row count is a hole too");
  const sorted = "SELECT * FROM items i ${whereClause} ORDER BY ${sortColumn} ${sortDir} LIMIT 10";
  const r2 = read(sorted, holesOf(sorted, /\$\{(\w+)\}/g));
  assert.equal(r2.statements.length, 1);
  assert.equal(r2.statements[0].partial, undefined, "read whole once the clause holes are absent");
  assert.deepEqual(r2.statements[0].holes, [{ expr: "sortColumn", at: "value" }, { expr: "whereClause", at: "clause" }, { expr: "sortDir", at: "clause" }], "the hole the errors sit on is the one read as absent");
  const fmt = read("SELECT id FROM t ORDER BY id DESC LIMIT {n}");
  assert.equal(fmt.statements.length, 1);
  holds(fmt.statements[0], { verb: "select", reads: [{ table: "t", columns: ["id"] }], dialect: ["str.format"] });
});
