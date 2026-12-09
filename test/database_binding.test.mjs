// Which database a table lives in, where the code does not say (2026-11-03,
// M-BINDINGS, src/server/database_binding.ts, scripts/cli/databases.mjs): a
// field review's pool chose one of five databases from an environment variable
// at run time, and no input a person could agree said which held which tables.
// Fixture test/fixtures/data/databases_demo (its README says what each file is
// for), copied to a throwaway folder: .vibegraph/databases.json is written there.
//
//   npm run test:database-binding
import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { dataZonesWithPlacement } from "../src/server/data_zones.ts";
import { bindStore, loadDatabases, proposeDatabases, saveDatabases, stateDatabase } from "../src/server/database_binding.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { runDatabases } from "../scripts/cli/databases.mjs";
import { formatDataZonesMd } from "../scripts/cli/data_zones.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";

actAsPerson(); // these tests act as a person; an agent's steps set a mark themselves

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
let tmp, root, env;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-databases-"));
  root = join(tmp, "proj");
  cpSync(join(REPO, "test/fixtures/data/databases_demo"), root, { recursive: true });
  env = buildPolyglotEnvelope(root).envelope;
});
after(() => rmSync(tmp, { recursive: true, force: true }));

const zones = () => dataZonesWithPlacement(root, env);
const opsOf = (z, table) => { const t = z.tables.find((x) => x.table === table); return [...t.writers, ...t.readers]; };
const cli = (...args) => runDatabases([...args, "--root", root]);

test("before any binding: the pool is three variables, one read names nothing, the browser-write finding hedges", () => {
  const z = zones();
  const pool = opsOf(z, "sales.orders")[0].store;
  assert.deepEqual(pool.env, ["EAST_DATABASE_URL", "NORTH_DATABASE_URL", "SOUTH_DATABASE_URL"]);
  assert.deepEqual(pool.names, []);
  assert.equal(pool.database, undefined);
  assert.equal(opsOf(z, "audit_log")[0].store, null);
  const bw = z.findings.find((f) => f.kind === "browser-write" && f.zone === "points_ledger");
  assert.match(bw.evidence.join("\n"), /unless a deploy points those variables at one database/);
  assert.match(formatDataZonesMd(z), /`sales\.orders`: .*to an unnamed database, EAST_DATABASE_URL, NORTH_DATABASE_URL, SOUTH_DATABASE_URL/);
  assert.ok(z.limits.some((l) => /databases propose/.test(l)));
});

test("propose reads the selectors: one database per pool variable, said as a pool; one per alias; what only one reaches, it holds", () => {
  const z = zones();
  const ops = z.tables.flatMap((t) => [...t.writers, ...t.readers]);
  const p = proposeDatabases(ops);
  assert.deepEqual(p.map((d) => d.id).sort(), ["app-db", "east", "ledger-db", "north", "south"]);
  const north = p.find((d) => d.id === "north");
  assert.deepEqual(north.env, ["NORTH_DATABASE_URL"]);
  assert.deepEqual(north.holds, {});
  assert.match(north.evidence.join("\n"), /a pool there chooses at run time between it and EAST_DATABASE_URL, SOUTH_DATABASE_URL/);
  const app = p.find((d) => d.id === "app-db");
  assert.deepEqual(app.names, ["@app-db"]);
  assert.deepEqual(app.env, ["APP_DB_ALIAS"]);
  // points_ledger is reached through two databases, so neither alone holds it
  assert.deepEqual(app.holds, {});
  assert.ok(p.every((d) => d.status === "proposed" && d.by === "facts"));
});

test("a proposed entry counts for nothing; a person's statement binds every operation it covers", () => {
  const r = cli("propose");
  assert.equal(r.exitCode, 0, r.text);
  assert.match(r.text, /5 database\(s\) proposed/);
  // proposed only: nothing bound
  assert.equal(opsOf(zones(), "sales.orders")[0].store.database, undefined);
  // a person states what north and east hold (NODE_TEST_CONTEXT stands for a terminal)
  assert.equal(cli("edit", "north", "--schemas", "sales", "--tables", "audit_log").exitCode, 0);
  assert.match(cli("edit", "east", "--schemas", "geo").text, /^agreed: east/);
  const r2 = cli("agree", "app-db", "ledger-db");
  assert.equal(r2.exitCode, 0, r2.text);
  const z = zones();
  const orders = opsOf(z, "sales.orders")[0].store;
  assert.equal(orders.database, "north");
  assert.match(orders.boundBy, /the agreed binding puts `sales\.orders` in north; the code chooses at run time among an unnamed database \(EAST_DATABASE_URL, NORTH_DATABASE_URL, SOUTH_DATABASE_URL\)/);
  assert.equal(opsOf(z, "geo.regions")[0].store.database, "east");
  // the read the code names no database for, settled by the table
  assert.equal(opsOf(z, "audit_log")[0].store.database, "north");
  // the browser write and the server read: two agreed databases, said without the hedge
  const bw = z.findings.find((f) => f.kind === "browser-write" && f.zone === "points_ledger");
  const text = bw.evidence.join("\n");
  assert.match(text, /different databases: app-db against ledger-db, by the agreed database binding/);
  assert.doesNotMatch(text, /unless a deploy/);
  assert.match(text, /the write goes to app-db/);
  const md = formatDataZonesMd(z);
  assert.match(md, /`sales\.orders`: .*\(in north, agreed binding\)/);
  assert.match(md, /`audit_log`: .*\(in north, agreed binding\)/);
  assert.ok(z.limits.some((l) => /4 agreed, \d+ operation\(s\) bound/.test(l)));
  // the leftover south proposal is still waiting
  assert.equal(loadDatabases(root).databases.find((d) => d.id === "south").status, "proposed");
});

test("a binding never overrides the code: where the code sends a table elsewhere, a finding, and the code's store stands", () => {
  assert.equal(cli("edit", "ledger-db", "--tables", "points_ledger").exitCode, 0);
  const z = zones();
  const [write, read] = [z.tables.find((t) => t.table === "points_ledger").writers[0], z.tables.find((t) => t.table === "points_ledger").readers[0]];
  assert.equal(read.store.database, "ledger-db");
  // the browser write still goes where its own selector says
  assert.equal(write.store.database, "app-db");
  const f = z.findings.find((x) => x.kind === "database-binding");
  assert.equal(f.zone, "points_ledger");
  assert.equal(f.severity, "review");
  assert.match(f.evidence.join("\n"), /the code sends `points_ledger` to @app-db \(APP_DB_ALIAS\) through web\/lib\/clientDb\.ts, and the agreed binding says it is in ledger-db/);
  // two agreed databases may not both hold one table
  const clash = cli("edit", "north", "--schemas", "sales,geo");
  assert.equal(clash.exitCode, 1);
  assert.match(clash.text, /east already holds geo/);
  // the pure rule, on a handle that names exactly one agreed database
  const h = { via: "x.ts", key: "database_id", names: ["@app-db"], env: ["APP_DB_ALIAS"], at: "x.ts:1" };
  assert.equal(bindStore(h, "anything", loadDatabases(root).databases.filter((d) => d.status === "ratified")).store.database, "app-db");
});

test("the doors: a model's statement is a proposal, agreeing is a person's step, the inbox decides through the same function", () => {
  const s = stateDatabase(loadDatabases(root), { id: "archive", env: ["ARCHIVE_DATABASE_URL"], holds: { schemas: ["old"] } }, "agent");
  assert.equal(s.entry.status, "proposed");
  assert.equal(s.entry.by, "agent");
  saveDatabases(root, s.table);
  // a model's proposal binds nothing
  assert.equal(bindStore(null, "old.thing", loadDatabases(root).databases.filter((d) => d.status === "ratified")).store, null);
  assert.equal(personOnlyStep("databases", ["agree", "archive"]), "databases agree");
  assert.equal(personOnlyStep("databases", ["reject", "archive"]), "databases reject");
  assert.equal(personOnlyStep("databases", ["remove", "archive"]), "databases remove");
  assert.equal(personOnlyStep("databases", ["propose"]), null);
  const items = buildInbox(root, { git: false });
  const item = items.find((i) => i.id === "database:archive");
  assert.ok(item, items.map((i) => i.id).join(", "));
  assert.equal(item.kind, "database");
  assert.match(item.title, /a database \(PROPOSED\): archive, reached through ARCHIVE_DATABASE_URL, holding schema old/);
  const d = decideInbox(root, "database:archive", "agree", { who: "Ben", via: "inbox" });
  assert.equal(d.ok, true, d.detail);
  const saved = JSON.parse(readFileSync(join(root, ".vibegraph/databases.json"), "utf-8")).databases.find((x) => x.id === "archive");
  assert.equal(saved.status, "ratified");
  assert.equal(saved.decided.who, "Ben");
  // a malformed statement is refused, never coerced
  assert.match(cli("add", "bad id!", "--env", "X").text, /refused: an id is a short name/);
  assert.match(cli("add", "lonely").text, /refused: say how the code reaches it/);
});
