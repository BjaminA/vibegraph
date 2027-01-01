// THE ARCHITECTURE GROUPING BENCHMARK. The scorer has to be
// trusted before any grouping is compared with it, so what is pinned here is
// mostly the scorer: hand-made groupings with known answers, two bad controls
// that must fail different measures, empty denominators that stay empty, and an
// answer key that is refused when it is wrong. Then the shipping pipeline, run
// on copies: one process holding two responsibilities, the three states a file
// can be in, the held-out variant, input order, and the fixtures left alone.
//
//   npm run test:arch-bench
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { answerProblems, checkUnits, loadAnswers, parseAnswers } from "../bench/arch/answers.mjs";
import { CONTROLS, METHODS } from "../bench/arch/methods.mjs";
import { REPO, prng, shuffled } from "../bench/arch/pipeline.mjs";
import { renderReport } from "../bench/arch/render.mjs";
import { SEEDS, buildReport, differences } from "../bench/arch/report.mjs";
import { coverage, rate, scorePairs, unsupportedPlacements, verdicts } from "../bench/arch/score.mjs";
import { stats } from "../bench/arch/timing.mjs";

const KEY = join(REPO, "bench/arch/answers.v1.json");
const raw = () => JSON.parse(readFileSync(KEY, "utf-8"));

/** Every file under a folder, by content, so any write shows. */
function treeHash(root) {
  const h = createHash("sha256");
  const visit = (dir) => {
    for (const e of readdirSync(join(REPO, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name === "__pycache__") continue;
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) visit(p); else h.update(p).update(readFileSync(join(REPO, p)));
    }
  };
  visit(root);
  return h.digest("hex");
}

let report, before1, after1;
before(() => {
  const cases = loadAnswers(KEY);
  const hashes = () => Object.fromEntries(cases.map((c) => [c.id, treeHash(c.root)]));
  before1 = hashes();
  report = buildReport(cases);
  after1 = hashes();
});
const caseOf = (id) => report.cases.find((c) => c.id === id);

// ── the scorer, on hand-made groupings ───────────────────────────────────

const pair = (id, a, b, label) => ({ id, a, b, label });
const PAIRS = [
  pair("p1", "a", "b", "must-link"), pair("p2", "a", "c", "must-link"), pair("p3", "a", "x", "must-link"),
  pair("p4", "a", "d", "must-separate"), pair("p5", "b", "c", "must-separate"), pair("p6", "d", "x", "must-separate"),
  pair("p7", "b", "d", "ambiguous"),
];

test("the scorer counts links, misses and abstentions apart; an ambiguous pair moves no rate", () => {
  // a, b and d together; c alone; x in no group
  const s = scorePairs(PAIRS, new Map([["a", ["g1"]], ["b", ["g1"]], ["d", ["g1"]], ["c", ["g2"]]]));
  assert.deepEqual([s.correctLinks, s.falseLinks, s.missedLinks, s.correctSeparations], [1, 1, 1, 1]);
  assert.deepEqual(s.abstentions, { mustLink: 1, mustSeparate: 1 });
  assert.deepEqual(s.precision, { numerator: 1, denominator: 2, value: 0.5 });
  // the abstained must-link pair is a miss: three were asked for, one was given
  assert.deepEqual(s.recall, { numerator: 1, denominator: 3, value: 0.3333 });
  assert.equal(s.outcomes.find((o) => o.id === "p7").placed, "together");
  const without = scorePairs(PAIRS.filter((p) => p.label !== "ambiguous"), new Map([["a", ["g1"]], ["b", ["g1"]], ["d", ["g1"]], ["c", ["g2"]]]));
  assert.deepEqual([without.precision, without.recall], [s.precision, s.recall]);
});

test("two units are together when they share any group, not only when they share all", () => {
  const s = scorePairs([pair("p", "a", "b", "must-link")], new Map([["a", ["g1", "g2"]], ["b", ["g2", "g3"]]]));
  assert.equal(s.outcomes[0].placed, "together");
});

test("an empty denominator is unavailable, never 0 or 1", () => {
  assert.deepEqual(rate(0, 0), { numerator: 0, denominator: 0, value: null });
  const none = scorePairs([pair("p", "a", "b", "must-separate")], new Map([["a", ["g1"]], ["b", ["g2"]]]));
  assert.equal(none.precision.value, null);
  assert.equal(none.recall.value, null);
  assert.deepEqual(verdicts(none), { precision: "unavailable", recall: "unavailable" });
  // and it reads that way on the page
  assert.match(renderReport(report), /unavailable \(0\/0\)/);
  assert.doesNotMatch(renderReport(report), /NaN|undefined|null/);
});

test("coverage is over every eligible unit; a placement nothing supports is named", () => {
  const placed = new Map([["a", ["g1"]], ["log", ["g1"]], ["ghost", ["g1"]], ["shared", ["g1", "g2"]]]);
  assert.deepEqual(coverage(["a", "b", "log", "shared"], placed), { numerator: 3, denominator: 4, value: 0.75, unassigned: ["b"] });
  assert.deepEqual(unsupportedPlacements(["a", "b", "log", "shared"], ["log", "shared"], placed), [
    { id: "ghost", why: "not an eligible unit" },
    { id: "log", why: "no single owner, placed in exactly one group" },
  ]);
});

test("the two controls fail different measures", () => {
  const { "over-merged": merged, "over-split": split } = report.controls;
  assert.deepEqual(merged.verdicts, { precision: "fail", recall: "pass" });
  assert.equal(merged.total.recall.value, 1);
  assert.deepEqual(split.verdicts, { precision: "unavailable", recall: "fail" });
  assert.equal(split.total.recall.value, 0);
  assert.equal(split.total.precision.value, null);
  // on the axis 1B is about, as well as over all four
  assert.deepEqual([merged.byAxis.logical.verdicts, split.byAxis.logical.verdicts], [merged.verdicts, split.verdicts]);
  assert.equal(CONTROLS.length, 2);
});

// ── the shipping pipeline ────────────────────────────────────────────────

test("one process, two responsibilities: the runtime grouping is right and nobody claims the logical owner", () => {
  const e = report.example;
  assert.equal(e.holds, true);
  assert.deepEqual([e.a, e.b], ["src/invoices/routes.ts:createInvoice", "src/revenue/routes.ts:showRevenue"]);
  assert.deepEqual(e.group, ["cluster:api-express:."]);
  assert.deepEqual([e.runtime.label, e.runtime.placed], ["must-link", "together"]);
  assert.deepEqual([e.logical.label, e.logical.claimedBy], ["must-separate", []]);
  for (const m of METHODS) {
    const logical = caseOf("reporting_app").methods[m.id].axes.logical["entry-point"];
    assert.equal(logical.claimed, false);
    assert.ok(logical.unresolved.includes("ra-l04"), `${m.id} leaves the pair unresolved`);
    assert.equal(logical.precision, undefined, "no score where nothing is claimed");
  }
  const page = renderReport(report);
  assert.match(page.split("## Headline results")[0], /createInvoice.*showRevenue[\s\S]*Runtime: correct[\s\S]*Logical: unresolved/);
  assert.match(page, /## Diagnostic, not a claim/);
});

test("a method is scored only on the axes it claims, and says why it claims them", () => {
  assert.deepEqual(report.methods.map((m) => [m.id, Object.keys(m.claims).sort()]), [["clusters", ["deployment", "runtime"]], ["fact-groups", ["deployment", "trust"]]]);
  for (const m of report.methods) for (const why of Object.values(m.claims)) assert.ok(why.length > 20);
  // who runs it and what ships together come from different fact groups
  const facts = caseOf("processes_demo").methods["fact-groups"];
  assert.deepEqual(facts.groups.map((g) => g.kind).sort(), ["account", "account", "process"]);
  assert.equal(facts.axes.trust["entry-point"].coverage.numerator + facts.axes.deployment["entry-point"].coverage.numerator, 4);
});

test("the trace keeps three states apart: not parsed, parsed but unassigned, placed", () => {
  const { trace, eligible } = caseOf("reporting_app");
  assert.deepEqual(trace.fileStates["not-parsed"].map((x) => x.id), ["src/invoices/Receipt.vue"]);
  assert.deepEqual(trace.fileStates["parsed-unassigned"], ["src/barcode/digits.ts", "src/barcode/encode.ts"]);
  assert.equal(trace.fileStates.placed.length, 10);
  assert.equal(eligible.modules, 13, "all three states are eligible");
  const at = (stage) => trace.files.find((s) => s.stage === stage);
  assert.deepEqual([at("seen").count, at("parsed").count, at("on a thread").count], [13, 12, 10]);
  assert.deepEqual(at("parsed").dropped, ["src/invoices/Receipt.vue"]);
  assert.deepEqual(at("on a thread").dropped, trace.fileStates["parsed-unassigned"]);
  assert.equal(trace.entryPoints.at(-1).count, 7);
  assert.equal(trace.edges.model.inSystemMap, trace.edges.model.edges.length);
});

test("five seeded shuffles change nothing; the comparison would name what moved", () => {
  assert.equal(SEEDS.length, 5);
  for (const c of report.cases) {
    assert.deepEqual(c.shuffles.runs.map((r) => r.seed), SEEDS);
    assert.deepEqual(c.shuffles.runs.flatMap((r) => r.differences), [], c.id);
  }
  assert.deepEqual(shuffled([1, 2, 3, 4, 5, 6], prng(1)), shuffled([1, 2, 3, 4, 5, 6], prng(1)), "seeded");
  assert.ok(SEEDS.some((s) => shuffled([1, 2, 3, 4, 5, 6], prng(s)).join() !== "1,2,3,4,5,6"), "and really shuffled");
  assert.deepEqual(differences({ a: "g1", b: "g1" }, { a: "g2", b: "g1", c: "g3" }), [
    { id: "a", unshuffled: "g1", shuffled: "g2" }, { id: "c", unshuffled: null, shuffled: "g3" },
  ]);
});

test("the held-out variant is scored by the same labels through its own path map, apart from the headline", () => {
  const [base, held] = [caseOf("reporting_app"), caseOf("reporting_app_heldout")];
  assert.equal(held.labelsOf, "reporting_app");
  assert.deepEqual(report.heldOut.cases, ["reporting_app_heldout"]);
  assert.ok(!report.headline.cases.includes("reporting_app_heldout"));
  const ids = (c) => c.methods.clusters.axes.runtime["entry-point"].outcomes.map((o) => o.id);
  assert.deepEqual(ids(held), ids(base));
  // no path is shared, so a method cannot have learnt one from the other
  const files = (c) => Object.keys(c.methods.clusters.assignments.module);
  assert.deepEqual(files(held).filter((f) => files(base).includes(f)), []);
});

test("labels nobody reviewed never reach a headline total", () => {
  assert.equal(caseOf("fleet_telemetry").status, "pending-maintainer-review");
  assert.ok(!report.headline.cases.includes("fleet_telemetry"));
  const without = parseAnswers({ ...raw(), cases: raw().cases.filter((c) => c.set === "headline") });
  assert.deepEqual(buildReport(without).headline, report.headline, "the totals are the same without the pending and held-out cases");
  assert.match(answerProblems({ ...raw(), cases: raw().cases.map((c) => (c.id === "fleet_telemetry" ? { ...c, set: "headline" } : c)) }).join("\n"), /cannot be in set "headline"/);
});

// ── the answer key ───────────────────────────────────────────────────────

test("the answer key is refused for an unknown unit, axis, label or version, and for a missing rationale", () => {
  assert.deepEqual(answerProblems(raw()), []);
  const broken = (change) => { const r = raw(); change(r.cases[0], r); return answerProblems(r).join("\n"); };
  assert.match(broken((c) => { c.pairs[0].a = "nobody"; }), /pair ra-l01: unknown unit "nobody"/);
  assert.match(broken((c) => { c.pairs[0].axis = "colour"; }), /unknown axis "colour"/);
  assert.match(broken((c) => { c.pairs[0].label = "maybe"; }), /unknown label "maybe"/);
  assert.match(broken((c) => { c.pairs[0].rationale = " "; }), /pair ra-l01: no rationale/);
  assert.match(broken((c) => { delete c.noSingleOwner[0].rationale; }), /noSingleOwner "log" has no rationale/);
  assert.match(broken((c) => { c.pairs[1] = { ...c.pairs[0], id: "again" }; }), /already labelled on this axis/);
  assert.match(broken((c) => { c.pairs[0].b = "tax"; }), /pairs an entry point with a module/);
  assert.match(broken((c) => { c.files.tax = "../tax.ts"; }), /not a path inside the case/);
  assert.match(broken((c, r) => { r.version = "2"; }), /unsupported version "2"/);
  assert.match(broken((c, r) => { delete r.cases[1].files.tax; }), /its path map must name exactly the files/);
  assert.throws(() => parseAnswers({ version: "1", cases: [] }), /was refused/);
  // sound on paper, and naming a file the project does not have
  const [kase] = parseAnswers(raw());
  assert.throws(() => checkUnits(kase, { entryPoints: [], modules: [] }), /the project does not hold: start/);
});

test("the fixtures carry no expected label, and a run leaves them as they were", () => {
  assert.deepEqual(after1, before1);
  for (const root of ["test/fixtures/arch/reporting_app", "test/fixtures/arch/reporting_app_heldout"]) {
    for (const f of readdirSync(join(REPO, root), { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) {
      const rel = join(f.parentPath, f.name).slice(REPO.length + root.length + 2);
      assert.doesNotMatch(`${rel}\n${readFileSync(join(f.parentPath, f.name), "utf-8")}`, /billing|reporting|component|must-link|must-separate|ambiguous/i, rel);
    }
  }
});

test("the report holds no clock, revision or machine path; percentiles are nearest rank", () => {
  assert.doesNotMatch(JSON.stringify(report), /vg-arch-bench-|"revision"|"at":|\/tmp\//);
  assert.ok(!JSON.stringify(report).includes(REPO));
  assert.deepEqual(stats([5, 1, 4, 2, 3]), { n: 5, p50: 3, p95: 5, min: 1, max: 5, spread: 4, stdev: 1.58 });
});
