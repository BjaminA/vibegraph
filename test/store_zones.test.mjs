// Stores: which database a query goes to, a store written from the browser,
// shell and Python cache writers, and every line seen / declared / unseen
// (2026-10-29, src/server/store_identity.ts, store_placement.ts,
// script_zones.ts, data_zones.ts, from a field review: browser code wrote four
// ledger tables through a platform client no lens read, the shell orchestrators
// that fill a cache were invisible, test fixtures were listed as writers, and
// "no write found" was said of tables whose writer the lens could not see).
// Fixture test/fixtures/data/stores_demo (its README says what each file is for).
//
//   npm run test:store-zones
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { checkConstraint } from "../src/server/constraint_grammar.ts";
import { dataZonesForProject, dataZonesWithPlacement } from "../src/server/data_zones.ts";
import { sameStore } from "../src/server/store_identity.ts";
import { harvestRules } from "../src/server/rule_harvest.ts";

const ROOT = "test/fixtures/data/stores_demo";
let env, z, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-stores-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  z = dataZonesWithPlacement(ROOT, env);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const table = (t) => z.tables.find((x) => x.table === t);
const family = (k) => z.files.find((x) => x.key === k);

test("SQL handed to the project's own funnel is read, whatever the client is called: a constant, a local and pushed statements", () => {
  const ledger = table("ledger");
  const w = ledger.writers.filter((o) => o.file === "web/lib/ledger.ts");
  // 2026-11-01 (M-SQL): the SQL reader names a definition by what it defines
  assert.deepEqual([...new Set(w.map((o) => o.verb))].sort(), ["create table", "insert", "update"]);
  assert.ok(w.every((o) => o.via === "bulkUpdate"), "the call the statements were handed to");
  assert.deepEqual(table("notes").writers.map((o) => o.file), ["web/lib/ledger.ts"]);
  // statements a function of the file builds and returns, and an array another module exports
  assert.deepEqual(table("holds").writers.map((o) => [o.file, o.fn, o.verb]), [["web/lib/server/balance.ts", "settle", "delete"]]);
  assert.deepEqual(table("ledger").writers.filter((o) => o.fn === "reset").map((o) => o.verb).sort(), ["delete", "insert"]);
  assert.deepEqual(table("ledger_archive").readers.map((o) => o.fn), ["reset"]);
});

test("a test file's SQL is a fixture: listed apart, never a writer", () => {
  const ledger = table("ledger");
  assert.ok(!ledger.writers.some((o) => o.file.includes("__tests__")));
  assert.deepEqual(ledger.fixtures.map((o) => o.file), ["web/lib/__tests__/ledger.test.ts"]);
});

test("each side says which database it goes to, followed through locals, returns, defaults and imported constants", () => {
  const w = table("ledger").writers.find((o) => o.file === "web/lib/ledger.ts").store;
  assert.equal(w.via, "web/lib/clientDb.ts");
  assert.equal(w.key, "database_id");
  assert.deepEqual(w.names, ["@browser-db", "@browser-db--…"]);
  assert.deepEqual(w.env, ["BROWSER_DB_ALIAS"]);
  const r = table("ledger").readers.find((o) => o.file === "web/lib/server/balance.ts").store;
  assert.equal(r.via, "web/lib/server/db.ts", "a receiver typed ServerDb goes through the file that declares it");
  assert.deepEqual(r.names, ["@server-db"]);
  assert.deepEqual(r.env, ["SERVER_DB_ID"]);
  assert.equal(sameStore(w, r).same, false);
  assert.match(sameStore(w, r).why, /^different stores: .* unless a deploy points those variables at one database$/);
  const audit = table("notes").readers.find((o) => o.file === "web/lib/server/audit.ts").store;
  assert.equal(sameStore(w, audit).same, true, "the server reading through the browser's own funnel");
  assert.equal(sameStore(w, null).same, null);
});

test("a store written from the browser: same store is high, a different store of the same name is said", () => {
  const f = (zone) => z.findings.find((x) => x.kind === "browser-write" && x.zone === zone);
  const notes = f("notes");
  assert.equal(notes.severity, "high");
  assert.match(notes.title, /reads that same store: the server acts on what the client wrote$/);
  assert.match(notes.evidence.join("\n"), /web\/lib\/ledger\.ts runs in the browser: imported by `web\/components\/Wallet\.tsx`, which says "use client"/);
  const ledger = f("ledger");
  assert.equal(ledger.severity, "review", "a name that reads like authority, with a different store server-side");
  assert.match(ledger.title, /; the server reads a different store of the same name$/);
  assert.match(ledger.evidence.join("\n"), /a word match, not a verdict/);
  assert.equal(dataZonesForProject(ROOT, env).findings.filter((x) => x.kind === "browser-write").length, 0, "without where code runs there is no such finding");
});

test("every line is seen, declared or unseen, with the reason", () => {
  assert.equal(table("ledger").state, "seen");
  const imports = table("imports");
  assert.equal(imports.state, "unseen");
  assert.match(imports.why, /^no writer in the code this lens reads/);
  const declared = dataZonesForProject(ROOT, env, undefined, { declared: [{ store: "imports", who: "the nightly import job", cite: "ops/README.md:4" }] });
  const d = declared.tables.find((x) => x.table === "imports");
  assert.equal(d.state, "declared");
  assert.equal(d.why, "written outside the code read: the nightly import job (ops/README.md:4)");
});

test("shell writes under a cache root: a redirect, mv and a cut suffix; a temporary file is not a family", () => {
  const out = family("company/*/*/*.json");
  assert.equal(out.family, "company/{KEY}/{SUBDIR}/{STEM}.json");
  assert.deepEqual(out.writers.map((o) => [o.file, o.via]), [["scripts/fill_cache.sh", "mv"]]);
  assert.deepEqual(family("company/*/*/*.meta.json").writers.map((o) => o.via), ["a redirect (>)"]);
  assert.ok(!z.files.some((x) => /\.tmp/.test(x.family)), "the temporary file the mv moves is not a family");
  // a root variable that carries its own subfolder: the family starts there
  assert.deepEqual(family("people/*/profile.json").writers.map((o) => o.file), ["scripts/fill_people.sh"]);
  const shellIr = env.files["scripts/fill_cache.sh"];
  const redirected = shellIr.nodes.filter((n) => n.redirects).map((n) => n.redirects.map((r) => r.target));
  assert.deepEqual(redirected, [["\"$TMP\""], ["\"${OUT_FILE%.json}.meta.json\""]], "`2>&1` duplicates a descriptor: not a write");
});

test("a pattern is a POSSIBLE writer of a family no writer was seen for, never a second writer", () => {
  const report = family("company/*/accounts/report.json");
  assert.deepEqual(report.writers, []);
  assert.deepEqual(report.possibleWriters.map((o) => o.file), ["scripts/fill_cache.sh"]);
  assert.equal(report.state, "seen");
  assert.match(report.why, /^possibly written by scripts\/fill_cache\.sh:\d+, whose file name is decided at run time/);
});

test("Python open(…, \"w\") under a data root", () => {
  assert.deepEqual(family("exports/rows.json").writers.map((o) => [o.file, o.fn, o.via]), [["jobs/export.py", "export", "open()"]]);
});

test("placement rules: writes only from server code, and an import kept out of browser code, violated at the line", () => {
  const facts = buildQualityFacts({ envelope: env, root: ROOT, commit: "test", stack: buildStackIndex(env, ROOT) });
  const onServer = checkConstraint(facts, { rule: "writers-only", zone: "ledger", runsIn: "server" });
  assert.equal(onServer.verdict, "violated");
  assert.match(onServer.reason, /written outside code that runs only in the server: record \(web\/lib\/ledger\.ts:\d+, runs in browser\)/);
  assert.equal(checkConstraint(facts, { rule: "writers-only", zone: "imports", runsIn: "server" }).verdict, "pass", "only read");
  const grpc = checkConstraint(facts, { rule: "import-only", tool: "@acme/grpc", files: [], runsIn: "browser" });
  assert.equal(grpc.verdict, "violated");
  assert.deepEqual(grpc.offenders, ["web/lib/rpcClient.ts"], "the offender stays the file");
  assert.match(grpc.reason, /: web\/lib\/rpcClient\.ts:2\.$/);
});

test("an agreed direction nothing checks is harvested, and its sentence maps to the check", () => {
  const r = harvestRules(ROOT, env, buildStackIndex(env, ROOT));
  const d = r.candidates.find((c) => c.where === "direction");
  assert.equal(d.tier, 1, "a person's own rule");
  assert.equal(d.under, "d1");
  assert.deepEqual(d.suggestedCheck, { rule: "import-only", tool: "@acme/grpc", files: [], runsIn: "browser" });
});
