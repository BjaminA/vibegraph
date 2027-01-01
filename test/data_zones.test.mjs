// Data zones (2026-10-28, src/server/file_zones.ts, sql_zones.ts, zone_checks.ts,
// zone_rules.ts, from a field review: two components wrote one cache file in
// two shapes while a docstring named one of them its single writer, and the
// data lens was empty). Fixture test/fixtures/data/zones_demo (its README says
// what each file is for).
//
//   npm run test:data-zones
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { checkConstraint, isConstraintCheck } from "../src/server/constraint_grammar.ts";
import { dataZonesForProject } from "../src/server/data_zones.ts";
import { deriveSqlZones, tablesOf } from "../src/server/sql_zones.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { runDataZones } from "../scripts/cli/data_zones.mjs";
import { harvestRules } from "../src/server/rule_harvest.ts";

const ROOT = "test/fixtures/data/zones_demo";
let env, z, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-zones-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  z = dataZonesForProject(ROOT, env);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const zone = (key) => z.files.find((f) => f.key === key);

test("a file family under a cache root, its writers with the shape each writes, its reader with the shape it expects", () => {
  const snap = zone("company/*/accounts/snapshot.json");
  assert.equal(snap.family, "company/{cn}/accounts/snapshot.json");
  const w = Object.fromEntries(snap.writers.map((x) => [x.file, x]));
  assert.equal(w["web/app/api/snapshot/route.ts"].shape, "array");
  assert.match(w["web/app/api/snapshot/route.ts"].shapeWhy, /checked to be an array by validateRows\(\) \(web\/lib\/validate\.ts:3\)/);
  assert.equal(w["mcp/src/build.ts"].shape, "object");
  assert.equal(w["mcp/src/build.ts"].via, "writeJsonAtomic", "through the atomic-write helper");
  assert.match(w["mcp/src/build.ts"].shapeWhy, /mergeSections\(\), declared to return Record<string, Row\[\]>/);
  assert.equal(snap.readers[0].file, "mcp/src/financials.ts");
  assert.equal(snap.readers[0].expects, "array");
  assert.equal(zone("company/*/accounts/snapshot.meta.json").writers[0].shape, "object");
});

test("what the zones make checkable: two writing processes, two shapes, a reader one writer breaks", () => {
  const f = z.findings.map((x) => `${x.severity} ${x.kind} ${x.zone}`);
  assert.deepEqual(f, [
    "review multi-writer company/{cn}/accounts/snapshot.json",
    "high shape-disagreement company/{cn}/accounts/snapshot.json",
    "high reader-shape company/{cn}/accounts/snapshot.json",
  ]);
  assert.match(z.findings[2].title, /^financials reads `company\/\{cn\}\/accounts\/snapshot\.json` as an array, and a writer writes an object$/);
  assert.deepEqual(z.findings[0].evidence.map((e) => e.split(":")[0]).sort(), ["mcp", "web"], "a process is the package");
});

test("SQL tables from the query text: a write by its clause, a read by FROM and JOIN, the text re-read where the parser cut it", () => {
  const t = Object.fromEntries(z.tables.map((x) => [x.table, x]));
  assert.deepEqual(Object.keys(t).sort(), ["md.company", "md.company_history", "md.psc"], "no `set` from ON CONFLICT … DO UPDATE SET");
  assert.deepEqual(t["md.company"].writers.map((w) => w.fn), ["upsertCompany"]);
  assert.deepEqual(t["md.psc"].writers.map((w) => w.file), ["scripts/prune.sh"], "psql -c, from a shell script");
  assert.deepEqual(t["md.psc"].readers.map((r) => r.fn), ["controllers"]);
  // 2026-11-01 (M-SQL): the IR keeps the SQL a call is handed whole, so the
  // source is not needed to read a name past the 80-character cut any more
  const noSource = deriveSqlZones(env.files).zones.map((x) => x.table).sort();
  assert.deepEqual(noSource, ["md.company", "md.company_history", "md.psc"], "read from the IR's own facts");
  assert.ok(t["md.company_history"].readers.every((r) => r.parsed), "and by the SQL reader, not the text one");
  // The cut rule, where a text has no facts: EXACTLY 80 characters is a cut
  // (its last word may be part of a name, so it is dropped); a longer text is
  // whole (a Python argument, a re-read line) and keeps its table. Until
  // 2026-11-01 any text of 80 or more lost its last word.
  const node = (arg) => ({ files: { "a.py": { nodes: [{ id: "module/q.call", type: "call", funcName: "cur.execute", line: 1, args: [arg] }] } } });
  const whole = JSON.stringify("select company_number, name, status, incorporated_on, dissolved_on from md.company_history");
  const cut = whole.slice(0, 80); // what a TS / Rust / C++ IR keeps: the opening quote and 79 more
  assert.ok(whole.length > 80 && cut.length === 80);
  assert.deepEqual(deriveSqlZones(node(cut).files).zones.map((x) => x.table), [], "no part of a name is read");
  assert.deepEqual(deriveSqlZones(node(whole).files).zones.map((x) => x.table), ["md.company_history"], "a whole long text keeps its last table");
  assert.deepEqual(tablesOf("insert into md.company (a) values ($1)"), { writes: ["md.company"], reads: [], verb: "insert" });
  assert.deepEqual(tablesOf("with recent as (select * from md.filing) select * from recent join md.company c on true"), { writes: [], reads: ["md.filing", "md.company"], verb: "with" });
});

test("writers-only: violated by the second writer, passed, and unverifiable for a zone the code does not touch", () => {
  const facts = buildQualityFacts({ envelope: env, root: ROOT, commit: "test", stack: buildStackIndex(env, ROOT) });
  const single = checkConstraint(facts, { rule: "writers-only", zone: "company/*/accounts/snapshot.json", files: ["web/app/api/snapshot/route.ts"] });
  assert.equal(single.verdict, "violated");
  assert.match(single.reason, /written outside web\/app\/api\/snapshot\/route\.ts: buildSnapshot \(mcp\/src\/build\.ts:21\)/);
  assert.equal(checkConstraint(facts, { rule: "writers-only", zone: "md.psc", files: ["scripts/"] }).verdict, "pass");
  assert.equal(checkConstraint(facts, { rule: "writers-only", zone: "company/{cn}/shares.json", files: ["x.ts"] }).verdict, "unverifiable");
  assert.equal(isConstraintCheck({ rule: "writers-only", zone: "md.psc", files: ["scripts/"] }), true);
  assert.equal(isConstraintCheck({ rule: "writers-only", zone: "md.psc" }), false, "who may write it must be said");
});

test("a harvested \"the single writer is X\" sentence suggests the writers-only clause it maps to", () => {
  const r = harvestRules(ROOT, env, buildStackIndex(env, ROOT));
  const c = r.candidates.find((x) => /single writer/.test(x.quote));
  assert.deepEqual(c.suggestedCheck, { rule: "writers-only", zone: "company/*/accounts/snapshot.json", files: ["web/app/api/snapshot/route.ts"] }, "the zone the code shows a second writer for, not its meta file");
});

test("the map draws a box per cache folder and per schema, an edge per process and operation", () => {
  const m = archModelForEnvelope(env, buildStackIndex(env, resolve(ROOT)), buildCrossingIndex(env), resolve(ROOT), undefined, { applyStore: false });
  const box = m.nodes.find((n) => n.id === "zone:files:company/*/accounts");
  assert.deepEqual(box.zoneOf.holds, ["snapshot.json", "snapshot.meta.json"]);
  assert.deepEqual(m.nodes.find((n) => n.id === "zone:sql:md").zoneOf.holds, ["md.company", "md.company_history", "md.psc"]);
  const into = (id) => m.edges.filter((e) => e.to === id).map((e) => `${e.from} ${e.protocol}`).sort();
  assert.deepEqual(into("zone:files:company/*/accounts"), ["cluster:mcp:mcp read", "cluster:mcp:mcp write", "cluster:web:web write"]);
  // found on the way: a tool named like the function it calls linked to its own handler
  assert.ok(env.threads.find((t) => t.entryPointId === "mcp/src/server.ts:financials").filesReached.includes("mcp/src/financials.ts"));
});

test("the command says it and exits 1 on a high finding", () => {
  const r = runDataZones([ROOT]);
  assert.equal(r.exitCode, 1);
  assert.match(r.text, /2 file families under a cache root, 3 SQL table\(s\); 3 finding\(s\)\./);
  assert.match(r.text, /- writes: buildSnapshot \(`mcp\/src\/build\.ts:21`\) through writeJsonAtomic, an object/);
});
