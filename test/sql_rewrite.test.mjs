// M-SQL.7 — the SQL edit floor (scripts/frontends/sql/rewrite_sql.mjs): the
// span-splice core with the SQL builder, no formatter, refusing only an edit
// that adds parse errors. On copies of test/fixtures/sql/shop_schema.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { capabilitiesForPath } from "../src/shared/languages.ts";

const REWRITE = join(process.cwd(), "scripts", "frontends", "sql", "rewrite_sql.mjs");
const PARSE = join(process.cwd(), "scripts", "frontends", "sql", "parse_sql.mjs");

function copy() {
  const dir = mkdtempSync(join(tmpdir(), "vg-sqlrw-"));
  cpSync(join("test", "fixtures", "sql", "shop_schema", "db"), join(dir, "db"), { recursive: true });
  return dir;
}
function rewrite(file, op, id, source = "") {
  const r = spawnSync(process.execPath, [REWRITE, file, op, ...(id ? [id] : [])], { input: source, encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const ids = (file) => JSON.parse(spawnSync(process.execPath, [PARSE, file], { encoding: "utf-8" }).stdout).nodes.map((n) => n.id);
const diffLines = (a, b) => { const x = a.split("\n"), y = b.split("\n"); return y.filter((l, i) => l !== x[i]); };

test("a .sql file is editable", () => {
  assert.equal(capabilitiesForPath("db/migrations/001_init.sql").edit, true);
  assert.equal(capabilitiesForPath("db/migrations/001_init.sql").run, false);
});

test("replace, insert after and delete a statement; only its lines change, unformatted, and no ;; is left", () => {
  const dir = copy();
  try {
    const f = join(dir, "db", "migrations", "001_init.sql");
    const pre = readFileSync(f, "utf-8");
    const r = rewrite(f, "replace_node", "module/create_index_orders.call", "CREATE INDEX orders_by_status ON orders (status);");
    assert.deepEqual(r, { success: true, formatted: false });
    const post = readFileSync(f, "utf-8");
    assert.deepEqual(diffLines(pre, post), ["CREATE INDEX orders_by_status ON orders (status);"]);
    assert.ok(!post.includes(";;"));
    assert.equal(rewrite(f, "insert_after", "module/create_table_customers.call", "CREATE TABLE tags (id SERIAL PRIMARY KEY, name TEXT);").success, true);
    assert.ok(ids(f).includes("module/create_table_tags.call"), "the inserted statement is a node, by the same builder");
    assert.equal(rewrite(f, "delete_node", "module/create_table_tags.call").success, true);
    assert.ok(!readFileSync(f, "utf-8").includes("tags"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an edit that breaks the SQL is refused and nothing is written; a partly-read file stays editable", () => {
  const dir = copy();
  try {
    const f = join(dir, "db", "migrations", "001_init.sql");
    const pre = readFileSync(f, "utf-8");
    const bad = rewrite(f, "replace_node", "module/create_index_orders.call", "CREATE INDEX ON orders (status");
    assert.equal(bad.success, false);
    assert.equal(bad.errorKind, "parse_error");
    assert.equal(readFileSync(f, "utf-8"), pre);
    // 003 holds a plpgsql body the grammar cannot read: an edit elsewhere in
    // it is judged against that count, not refused for it
    const g = join(dir, "db", "migrations", "003_functions.sql");
    const ok = rewrite(g, "replace_node", "module/create_trigger_orders_touch.call", "CREATE TRIGGER orders_touch AFTER UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION touch();");
    assert.equal(ok.success, true, JSON.stringify(ok));
    assert.match(readFileSync(g, "utf-8"), /AFTER UPDATE ON orders/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("replace a function: the new source must define the same function", () => {
  const dir = copy();
  try {
    const g = join(dir, "db", "migrations", "003_functions.sql");
    const ok = rewrite(g, "replace_function_body", "module/label.fn", "CREATE FUNCTION label(x INT) RETURNS TEXT LANGUAGE sql AS $$ SELECT 'order #' || x; $$;");
    assert.equal(ok.success, true, JSON.stringify(ok));
    assert.match(readFileSync(g, "utf-8"), /'order #' \|\| x/);
    const wrong = rewrite(g, "replace_function_body", "module/label.fn", "CREATE FUNCTION tag(x INT) RETURNS TEXT LANGUAGE sql AS $$ SELECT 'x'; $$;");
    assert.equal(wrong.errorKind, "wrong_node_kind");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
