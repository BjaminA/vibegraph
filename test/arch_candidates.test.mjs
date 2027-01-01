// CANDIDATE COMPONENTS. What is pinned here: billing and
// reporting apart inside one deployment, with shared code owned by neither;
// one file divided in two; a cycle kept whole and an unused library kept in
// sight; the same answer under any input order and any folder name; and no file
// or entry point lost. Then the comparison: a seeded Leiden, the choice rule on
// hand-made scores, and the hashes that show the method stayed frozen. What the
// view reports and the preview prints is test/arch_candidates_report.test.mjs.
//
//   npm run test:arch-candidates
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { loadAnswers } from "../bench/arch/answers.mjs";
import { leiden, leidenPartition } from "../bench/arch/leiden.mjs";
import { SIMPLE, LEIDEN, candidateViews, chooseMethod, factsFor, meetsBar } from "../bench/arch/methods1b.mjs";
import { REPO, analysisOf, derive, eligibleUnits, parseProject, withCopy } from "../bench/arch/pipeline.mjs";
import { METHOD_FILES, hashMethod, protocolProblems, readProtocol } from "../bench/arch/protocol1b.mjs";
import { SEEDS, scoreMethod } from "../bench/arch/report.mjs";
import { rate } from "../bench/arch/score.mjs";
import { partitionChange, shuffleRuns, stabilityOf } from "../bench/arch/stability.mjs";
import { saysGenerated } from "../src/server/arch_candidates_input.ts";
import { CANDIDATE_PARAMETERS, PARAMETER_REASONS } from "../src/server/arch_candidates_types.ts";
import { built, facts, op } from "./helpers/candidate_facts.mjs";

const cases = new Map();
before(() => {
  for (const key of ["answers.v1.json", "dev.v1.json"]) {
    for (const kase of loadAnswers(join(REPO, "bench/arch", key))) {
      if (kase.set === "pending" || !kase.pairs.some((p) => p.axis === "logical")) continue;
      withCopy(kase.root, (root) => {
        const parsed = parseProject(root), derived = derive(parsed.envelope, root), eligible = eligibleUnits(parsed, root);
        const facts = factsFor(parsed, derived, root), views = candidateViews(facts);
        const analysis = { ...analysisOf(parsed.envelope, derived, eligible), views };
        cases.set(kase.id, { kase, parsed, eligible, facts, views, analysis, shuffles: shuffleRuns(parsed, root, views, SEEDS) });
      });
    }
  }
});
const view = (id) => cases.get(id).views.simple;
const homes = (id, unit) => { const p = view(id).placements; return p.entryPoints[unit] ?? p.files[unit]; };
const together = (id, a, b) => homes(id, a).some((c) => homes(id, b).includes(c));
const wrong = (id, method = SIMPLE) => {
  const { kase, analysis } = cases.get(id);
  const s = scoreMethod(method, kase, analysis).axes.logical;
  return Object.values(s).flatMap((k) => k.outcomes).filter((o) => (o.label === "must-link" && o.placed !== "together") || (o.label === "must-separate" && o.placed !== "apart")).map((o) => o.id);
};
const at =(v, file) => v.placements.files[file];

// ── what the milestone asks for ──────────────────────────────────────────

test("one deployment, two responsibilities: createInvoice and showRevenue are in different components", () => {
  const inv = "src/invoices/routes.ts:createInvoice", rev = "src/revenue/routes.ts:showRevenue";
  assert.equal(homes("reporting_app", inv).length, 1);
  assert.equal(homes("reporting_app", rev).length, 1);
  assert.notDeepEqual(homes("reporting_app", inv), homes("reporting_app", rev));
  // and the map's own box still holds both: where code runs did not change
  const box = cases.get("reporting_app").analysis.clusters.find((c) => c.entryPoints.includes(inv));
  assert.ok(box.entryPoints.includes(rev));
});

test("the logger and the database client belong to neither component alone, and say who uses them", () => {
  const v = view("reporting_app");
  for (const file of ["src/lib/log.ts", "src/lib/db.ts"]) {
    assert.deepEqual(at(v, file), [], `${file} has no owner`);
    const s = v.shared.find((x) => x.files.includes(file));
    assert.ok(s.usedBy.length > 1, `${file} serves several`);
    assert.ok(s.reason && s.evidence.length);
  }
  assert.ok(v.wiring.some((w) => w.files.includes("src/server.ts") && w.starts.length > 1), "the start is wiring");
});

test("every authored logical pair on reporting_app is right, and on its renamed copy", () => {
  assert.deepEqual(wrong("reporting_app"), []);
  assert.deepEqual(wrong("reporting_app_heldout"), []);
  // Receipt.vue is parsed by nothing: it is placed by its folder, and says so
  const v = view("reporting_app");
  const m = v.components.flatMap((c) => c.modules).find((x) => x.file === "src/invoices/Receipt.vue");
  assert.equal(m.basis, "location");
  assert.match(v.notCovered.find((n) => n.id === m.file).reason, /placed only by where it is kept/);
});

test("a circular pair stays whole: both members listed, and its lines can be followed round", () => {
  const { cycles } = view("circular_pair");
  assert.equal(cycles.length, 1);
  const [c] = cycles, files = new Set(c.members.map((m) => m.split(":")[0]));
  assert.deepEqual([...files].sort(), ["src/appointments/calendar.ts", "src/appointments/slots.ts"]);
  assert.equal(c.keptWhole, true);
  const from = new Set(c.evidence.map((e) => `${e.from.split(":")[0]} ${e.to.split(":")[0]}`));
  assert.ok(from.has("src/appointments/calendar.ts src/appointments/slots.ts") && from.has("src/appointments/slots.ts src/appointments/calendar.ts"));
});

test("a library nothing reaches is a candidate of its own", () => {
  for (const [id, a, b] of [["reporting_app", "src/barcode/encode.ts", "src/barcode/digits.ts"], ["circular_pair", "src/microchip/number.ts", "src/microchip/remainder.ts"]]) {
    assert.equal(homes(id, a).length, 1);
    assert.ok(together(id, a, b));
    const c = view(id).components.find((x) => x.id === homes(id, a)[0]);
    assert.deepEqual([c.entryPoints, c.modules.length], [[], 2]);
  }
});

test("one file can hold several responsibilities, divided by symbol", () => {
  const api = (fn) => `museum/api.py:${fn}`;
  assert.ok(together("one_file_api", api("sell_ticket"), "museum/desk.py:refund_ticket"));
  assert.ok(together("one_file_api", api("add_object"), api("move_object")));
  assert.ok(!together("one_file_api", api("sell_ticket"), api("add_object")));
  assert.ok(!together("one_file_api", api("sell_ticket"), api("record_reading")));
  const holding = view("one_file_api").components.filter((c) => c.modules.some((m) => m.file === "museum/api.py" && m.symbols.length));
  assert.ok(holding.length >= 3, "the file is a module of each");
});

test("two programs over one table are one responsibility; a program that only reads it is not pulled in", () => {
  assert.ok(together("two_programs", "web/src/routes/episodes.ts:createEpisode", "worker/src/convert.ts:convertEpisode"));
  const v = view("reporting_app");
  assert.ok(v.edges.some((e) => e.type === "read" && e.from.startsWith("src/revenue/") && e.to === "table:invoices" && e.notJoining));
  const pair = v.boundaries.find((b) => b.crossing.some((e) => e.type === "read"));
  assert.match(pair.reason, /table:invoices/);
});

test("a subsystem lists components that calls or imports link, and never every component", () => {
  assert.equal(view("reporting_app").subsystems, undefined, "no component there uses another's code, so the level is left out");
  const v = view("two_programs"), known = new Set(v.components.map((c) => c.id));
  assert.equal(v.subsystems.length, 1);
  const [s] = v.subsystems;
  assert.ok(s.reason && s.components.length > 1 && s.components.length < known.size && s.components.every((c) => known.has(c)));
  const tie = v.boundaries.find((b) => s.components.includes(b.a) && s.components.includes(b.b));
  assert.ok(tie.crossing.some((e) => (e.type === "call" || e.type === "import") && !e.notJoining));
});

// ── nothing moves that should not, and nothing is lost ───────────────────

test("five shuffles give identical output, for both methods", () => {
  for (const [id, c] of cases) for (const s of c.shuffles) assert.deepEqual([s.simple.identical, s.leiden.identical], [true, true], `${id}, seed ${s.seed}`);
});

test("a renamed folder gives the same partition and the same component ids; so does an unrelated file", () => {
  const { kase, views, parsed } = cases.get("reporting_app");
  const s = stabilityOf((fn) => withCopy(kase.root, fn), views, Object.keys(parsed.envelope.files));
  assert.match(s.folderRename.renamed, / to src\/moved_here$/);
  for (const run of [s.folderRename, s.unrelatedFile]) {
    assert.ok(run.simple.pairs > 0);
    assert.deepEqual([run.simple.changed, run.simple.sameComponentIds], [0, true]);
  }
  assert.ok(s.oneCall.simple.added.from && s.oneCall.simple.added.to);
});

test("partition change counts the pairs whose relation changed", () => {
  const m = (o) => new Map(Object.entries(o));
  assert.deepEqual(partitionChange(m({ a: ["1"], b: ["1"], c: ["2"], gone: ["2"] }), m({ a: ["x"], b: ["y"], c: ["y"], fresh: ["x"] })), { units: 3, pairs: 3, changed: 2, share: 0.6667 });
  assert.equal(partitionChange(m({ a: ["1"] }), m({ a: ["1"] })).share, null, "one unit has no pairs: unavailable, not 0");
});

test("no source id is lost: each is placed, shared, wiring, unassigned or not covered", () => {
  for (const [id, { eligible, parsed, views }] of cases) {
    for (const v of [views.simple, views.leiden]) {
      const outside = new Set([...v.shared.flatMap((s) => [...s.files, ...s.symbols]), ...v.wiring.flatMap((w) => [...w.files, ...w.symbols]), ...v.unassigned.map((u) => u.id), ...v.notCovered.map((u) => u.id)]);
      for (const u of eligible.modules) assert.ok(v.placements.files[u.id]?.length || outside.has(u.id), `${id}: file ${u.id}`);
      for (const e of parsed.envelope.entryPoints) assert.ok(v.placements.entryPoints[e.id]?.length || outside.has(e.id), `${id}: entry point ${e.id}`);
      const known = new Set(v.components.map((c) => c.id));
      assert.equal(known.size, v.components.length, "component ids are unique");
      for (const gs of [...Object.values(v.placements.files), ...Object.values(v.placements.entryPoints)]) for (const g of gs) assert.ok(known.has(g));
      for (const u of [...v.unassigned, ...v.notCovered]) assert.ok(u.reason);
    }
  }
});

test("a process start or an HTTP call joins nothing and parts nothing", () => {
  const { facts: f, views } = cases.get("two_programs");
  assert.ok(views.simple.edges.some((e) => e.type === "crossing" || e.type === "launch"), "the case has hops");
  const without = built({ ...f, crossings: { all: [] } });
  assert.deepEqual(without.placements, views.simple.placements);
});

// ── the rules, on hand-made code ─────────────────────────────────────────

test("helpers with two users do not chain a whole project into one group", () => {
  const files = {};
  for (let i = 0; i < 12; i++) files[`part${i}.ts`] = { [`run${i}`]: [`own${i}.ts:keep${i}`, ...(i ? [`link${i - 1}.ts:help${i - 1}`] : []), ...(i < 11 ? [`link${i}.ts:help${i}`] : [])] };
  for (let i = 0; i < 12; i++) files[`own${i}.ts`] = { [`keep${i}`]: [] };
  for (let i = 0; i < 11; i++) files[`link${i}.ts`] = { [`help${i}`]: [] };
  const v = built(facts(files));
  const sizes = v.components.map((c) => c.modules.length);
  assert.ok(Math.max(...sizes) <= 6, `largest of ${sizes}`);
  assert.deepEqual(at(v, "part5.ts"), at(v, "own5.ts"), "a private helper stays with its one user");
  assert.notDeepEqual(at(v, "part3.ts"), at(v, "part8.ts"));
});

test("a cycle that holds most of the project is listed and is not joined as one", () => {
  const ring = Object.fromEntries([0, 1, 2, 3].map((i) => [`r${i}.ts`, { [`f${i}`]: [`r${(i + 1) % 4}.ts:f${(i + 1) % 4}`] }]));
  const whole = built(facts(ring));
  assert.deepEqual([whole.cycles.length, whole.cycles[0].keptWhole, whole.cycles[0].members.length >= 4], [1, false, true]);
  assert.ok(whole.cycles[0].evidence.length >= 4);
});

test("generated code forms no part and joins none: it follows its users", () => {
  const files = { "a.ts": { a: ["gen.ts:g", "a2.ts:x"] }, "a2.ts": { x: [] }, "b.ts": { b: ["gen.ts:g", "b2.ts:y"] }, "b2.ts": { y: [] }, "gen.ts": { g: [] } };
  const plain = built(facts(files)), marked = built(facts(files, { generated: ["gen.ts"] }));
  assert.deepEqual(at(plain, "a.ts"), at(plain, "b.ts"), "with nothing else to go on, one helper ties them");
  assert.notDeepEqual(at(marked, "a.ts"), at(marked, "b.ts"));
  assert.match(marked.unassigned.find((u) => u.id === "gen.ts").reason, /generated/);
  assert.equal(saysGenerated("// Code generated by protoc. DO NOT EDIT.\nexport {}"), true);
  assert.equal(saysGenerated("// Reads the report.\nconst x = 'generated by hand';"), false);
});

test("co-change is read only when supplied, and only breaks a tie", () => {
  const files = { "a.ts": { a: ["h.ts:h"] }, "b.ts": { b: ["h.ts:h"] }, "h.ts": { h: [] } };
  const tables = ["a", "b"].map((n) => ({ table: `t_${n}`, writers: [op(`${n}.ts`, n)], readers: [], migrations: [] }));
  const without = built(facts(files, { tables })), given = built(facts(files, { tables, coChange: [{ a: "h.ts", b: "b.ts", commits: 4 }] }));
  assert.ok(without.shared.some((s) => s.files.includes("h.ts")));
  assert.deepEqual(at(given, "h.ts"), at(given, "b.ts"));
  assert.notDeepEqual(at(given, "a.ts"), at(given, "b.ts"));
});

test("a file no frontend reads is placed by its folder only when every parsed neighbour agrees", () => {
  const files = { "x/a.ts": { a: ["x/b.ts:b"] }, "x/b.ts": { b: [] }, "y/c.ts": { c: ["y/d.ts:d"] }, "y/d.ts": { d: [] }, "y/e.ts": { e: ["z/f.ts:f"] }, "z/f.ts": { f: [] } };
  const v = built(facts(files, { notCovered: [{ id: "x/P.vue", reason: "r" }, { id: "y/Q.vue", reason: "r" }, { id: "z/R.vue", reason: "r" }] }));
  assert.deepEqual(at(v, "x/P.vue"), at(v, "x/a.ts"));
  assert.deepEqual([at(v, "y/Q.vue"), at(v, "z/R.vue")], [[], []], "neighbours disagree; one neighbour is not enough");
});

test("a walk that reaches its limit stops and says so", () => {
  const chain = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`c${i}.ts`, { [`f${i}`]: i < 7 ? [`c${i + 1}.ts:f${i + 1}`] : [] }]));
  const f = facts(chain, { entryPoints: [{ id: "c0.ts:f0", kind: "cli", file: "c0.ts", irNodeId: "module/f0.fn" }] });
  assert.equal(built(f, { parameters: { walkUnits: 3 } }).overlaps[0].stopped, true);
  assert.equal(built(f).overlaps.length, 0);
});

test("every parameter has a reason, and the protocol gives the values the code has", () => {
  assert.deepEqual(Object.keys(PARAMETER_REASONS), Object.keys(CANDIDATE_PARAMETERS));
  const said = readProtocol().parameters.simple;
  assert.deepEqual(Object.fromEntries(Object.entries(said).map(([k, v]) => [k, v.value])), CANDIDATE_PARAMETERS);
  for (const [k, v] of Object.entries(said)) assert.equal(v.reason, PARAMETER_REASONS[k]);
});

// ── the comparison ───────────────────────────────────────────────────────

test("Leiden finds two cliques joined by one line, the same way every time", () => {
  const clique = (xs) => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b, 1]));
  const lines = [...clique([0, 1, 2, 3]), ...clique([4, 5, 6, 7]), [3, 4, 1]];
  for (const seed of [1, 2, 3, 4, 5]) {
    const { community: c } = leiden(9, lines, { seed });
    assert.equal(new Set(c.slice(0, 4)).size, 1);
    assert.equal(new Set(c.slice(4, 8)).size, 1);
    assert.notEqual(c[0], c[4]);
    assert.ok(!c.slice(0, 8).includes(c[8]), "a node with no line stays alone");
    assert.deepEqual(leiden(9, lines, { seed }).community, c);
  }
  assert.deepEqual(leiden(3, [], {}).community, [0, 1, 2]);
  const { facts: f, views } = cases.get("one_file_api");
  assert.equal(JSON.stringify(built(f, { partition: leidenPartition() })), JSON.stringify(views.leiden));
  assert.deepEqual(wrong("reporting_app", LEIDEN), []);
});

test("the choice rule: each condition can refuse Leiden, and no held-out score means no decision", () => {
  const s = (correctLinks, correctSeparations, precision, recall) => ({ correctLinks, correctSeparations, precision, recall });
  const simple = s(10, 10, rate(10, 12), rate(10, 14)), better = s(12, 10, rate(12, 14), rate(12, 14));
  const cost = (ms, mb) => ({ simple: { medianMs: 100, peakMb: 100 }, leiden: { medianMs: ms, peakMb: mb } });
  assert.equal(chooseMethod({ heldOut: null, cost: cost(1, 1) }).reason, "not decided: held-out not opened");
  assert.equal(chooseMethod({ heldOut: { simple, leiden: better }, cost: null }).decided, false);
  assert.equal(chooseMethod({ heldOut: { simple, leiden: better }, cost: cost(200, 150) }).chosen, "leiden", "the limits themselves are allowed");
  const refused = (leidenScore, c) => chooseMethod({ heldOut: { simple, leiden: leidenScore }, cost: c });
  assert.match(refused(s(11, 10, rate(11, 12), rate(11, 14)), cost(1, 1)).reason, /morePairsRight/);
  assert.match(refused(s(13, 10, rate(13, 20), rate(13, 14)), cost(1, 1)).reason, /precisionNoLower/);
  assert.match(refused(s(9, 14, rate(9, 9), rate(9, 14)), cost(1, 1)).reason, /recallNoLower/);
  assert.match(refused(better, cost(201, 1)).reason, /buildTime/);
  assert.match(refused(better, cost(1, 151)).reason, /peakMemory/);
  for (const c of [cost(201, 1), cost(1, 151)]) assert.equal(refused(better, c).chosen, "simple");
});

test("the bar: precision above 0.38 and above the clusters', recall no lower; nothing to divide by is no pass", () => {
  const base = { precision: rate(5, 10), recall: rate(5, 10) };
  assert.equal(meetsBar({ precision: rate(6, 10), recall: rate(5, 10) }, base).success, true);
  assert.equal(meetsBar({ precision: rate(5, 10), recall: rate(9, 10) }, base).success, false);
  assert.equal(meetsBar({ precision: rate(9, 10), recall: rate(4, 10) }, base).success, false);
  assert.equal(meetsBar({ precision: rate(38, 100), recall: rate(5, 10) }, { ...base, precision: rate(1, 10) }).success, false);
  assert.equal(meetsBar({ precision: rate(0, 0), recall: rate(5, 10) }, base).success, false);
});

test("the method and the held-out set match the freeze, or a later change declares itself", (t) => {
  const p = readProtocol();
  assert.ok(METHOD_FILES.length && p.success && p.choiceRule);
  if (!p.freeze.method) {
    assert.deepEqual(p.freeze, { commit: null, at: null, method: null, heldOut: null });
    t.diagnostic("the protocol is not frozen yet, so there is no hash to compare");
  } else {
    assert.match(p.freeze.commit, /^[0-9a-f]{40}$/);
    assert.ok(p.freeze.heldOut);
    assert.deepEqual(protocolProblems(p), []);
  }
  // the check itself: a changed file is named until a later change declares it
  const now = hashMethod(), [file] = METHOD_FILES;
  const old = { ...p, laterChanges: [], freeze: { method: { files: { ...now.files, [file]: "0".repeat(64) } }, heldOut: null } };
  assert.equal(protocolProblems(old).length, 1);
  assert.match(protocolProblems(old)[0], new RegExp(file));
  assert.deepEqual(protocolProblems({ ...old, laterChanges: [{ file, reason: "r", effect: "none" }] }), []);
  assert.equal(protocolProblems({ ...old, laterChanges: [{ file }] }).length, 1, "a change with no reason declares nothing");
});
