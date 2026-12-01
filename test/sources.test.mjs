// What a draft may quote (2026-10-27, PLAN-M-PLANFLOW C2): one matcher over
// named sources (src/server/sources.ts), the project's own stated and ratified
// sources (project_sources.ts), and the gates folded onto them: the roadmap
// (its stages may quote an agreed scope line, and say which), the plan draft
// (each item records the document it quotes), the architecture draft and the
// software spec (unchanged verdicts). The plan is test/fixtures/plan/map_demo's.

import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkQuote, sourceSet, textSources, descriptionSource, normalizeForCite } from "../src/server/sources.ts";
import { projectSources } from "../src/server/project_sources.ts";
import { sourceWords, groundingWords } from "../src/shared/source_words.ts";
import { groundRoadmap } from "../src/server/build_plan_draft.ts";
import { validateBuildPlan } from "../src/server/build_plan.ts";
import { gatePlanDraft } from "../src/server/plan_draft.ts";
import { enforceGrounding } from "../src/server/system_draft.ts";
import { checkRoadmap } from "../src/server/roadmap_check.ts";
import { saveScope, proposeScope, decideScope } from "../src/server/plan_scope_store.ts";
import { normalizeForCite as fromSpecs } from "../src/server/software_draft.ts";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "fixtures/plan/map_demo");
const copy = () => { const d = mkdtempSync(join(tmpdir(), "vg-sources-")); cpSync(FIXTURE, d, { recursive: true }); return d; };
const scopeOf = (lines) => ({ lines, hashes: {}, basis: {}, codeHashes: {}, anchors: {}, model: "m", refused: [], omitted: [] });

test("one matcher: normalised, one stretch of one source, which sources hold it, too short refused", () => {
  const set = sourceSet([
    // an em dash in the source, a hyphen in the quote (built from its code point)
    { id: "doc:a", kind: "doc", standing: "document", text: `Readings arrive **every minute** from each pump ${String.fromCharCode(0x2014)} and are stored.` },
    { id: "doc:b", kind: "doc", standing: "document", text: "Each pump sends readings every minute." },
  ]);
  assert.deepEqual(checkQuote(set, "readings arrive every minute"), { ok: true, quote: "readings arrive every minute", sources: ["doc:a"] });
  assert.deepEqual(checkQuote(set, "every minute", { min: 1 }).sources, ["doc:a", "doc:b"], "every source that holds it");
  assert.equal(checkQuote(set, "from each pump - and are stored").ok, true, "dashes and spacing normalised");
  assert.deepEqual(checkQuote(set, "stored."), { ok: false, why: "short", quote: "stored." });
  assert.equal(checkQuote(set, "minute. Each pump sends").ok, false, "a quote never spans two sources");
  assert.equal(fromSpecs, normalizeForCite, "the software gate's normaliser is this one");
  assert.deepEqual(textSources([{ ref: "README.md", text: "x" }, { ref: "gone", text: null }], "doc").map((s) => s.id), ["doc:README.md"]);
});

test("the project's sources: the description, the objective, the AGREED scope lines; a proposed line grounds nothing", () => {
  const root = copy();
  try {
    let s = proposeScope(null, scopeOf([{ kind: "in", text: "readings stored through the API", cites: [] }, { kind: "out", text: "a mobile app", cites: [] }]));
    s = decideScope(s, "s1", "agree", { who: "Ben", via: "viewer" }).scope;
    saveScope(root, s);
    const src = projectSources(root, { description: "Forecast pump wear from readings." });
    assert.deepEqual(src.map((x) => [x.id, x.kind, x.standing]), [
      ["plan:description", "description", "stated"], ["plan:objective", "objective", "stated"], ["scope:s1", "scope", "ratified"],
    ]);
    assert.equal(src.find((x) => x.id === "scope:s1").by, "Ben");
    assert.deepEqual(projectSources(root, { description: "d", kinds: ["scope"] }).map((x) => x.id), ["scope:s1"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a roadmap stage may quote an agreed scope line, and says which; the roadmap check flags a quote whose source went", () => {
  const sources = [descriptionSource("A flask API with a sqlite note store."), { id: "scope:s2", kind: "scope", standing: "ratified", text: "POST /notes stores a note and returns it" }];
  const roadmap = { version: "1", description: "A flask API with a sqlite note store.", drafted: true, items: [
    { id: "api", capability: "the notes route", needs: [], groundedIn: "stores a note and returns it", status: "pending" },
    { id: "db", capability: "the store", needs: [], groundedIn: "a sqlite note store", status: "pending" },
    { id: "auth", capability: "sign-in", needs: [], groundedIn: "users sign in with Google", status: "pending" },
  ] };
  assert.equal(groundRoadmap(roadmap, sources, roadmap.description), 1, "the invented quote is demoted");
  assert.deepEqual(roadmap.items.map((i) => [i.groundedIn, i.groundedBy]), [
    ["stores a note and returns it", ["scope:s2"]], ["a sqlite note store", ["plan:description"]], [null, undefined],
  ]);
  assert.equal(validateBuildPlan(roadmap), null, "groundedBy is part of the stage's shape");
  assert.match(validateBuildPlan({ ...roadmap, items: [{ ...roadmap.items[0], groundedBy: "scope:s2" }] }), /groundedBy must be/);
  // the scope line is dropped later: the stage that rested on it is flagged
  const input = (srcs) => ({ roadmap, plan: null, specs: [], rules: [], tools: [], functions: [], files: [], languages: { Python: 1 }, envDeclared: [], sources: srcs });
  const flags = checkRoadmap(input([sources[0]])).flags.filter((f) => f.check === "grounding");
  assert.deepEqual(flags.map((f) => [f.stage, f.level]), [["api", "warn"]]);
  assert.match(flags[0].text, /is no longer in the agreed plan scope \(s2\): what it rested on changed/);
  assert.equal(checkRoadmap(input(sources)).flags.some((f) => f.check === "grounding"), false, "nothing moved, nothing flagged");
  assert.equal(groundingWords(["scope:s2", "plan:description"]), "the agreed plan scope (s2) and your description");
  assert.equal(sourceWords("brief:method:2"), "the ratified Brief (method 2)");
});

test("the plan draft records which document each quote is from; the architecture draft keeps its verdicts", () => {
  const docs = textSources([{ ref: "README.md", text: "The gateway forwards readings to the API and keeps nothing itself." }, { ref: "docs/ops.md", text: "Operators read forecasts on a dashboard each morning." }], "doc");
  const g = gatePlanDraft([
    { op: "add", section: "processes", item: { id: "gateway", kind: "backend", label: "Gateway", serves: "forwarding", cite: "forwards readings to the API" } },
    { op: "add", section: "processes", item: { id: "dash", kind: "frontend", label: "Dashboard", serves: "reading", cite: "operators read forecasts on a dashboard" } },
    { op: "add", section: "processes", item: { id: "made", kind: "backend", label: "Made up", serves: "x", cite: "a quote nobody wrote anywhere" } },
  ], docs);
  assert.deepEqual(g.ops.map((o) => [o.item.id, o.item.groundedBy]), [["gateway", ["doc:README.md"]], ["dash", ["doc:docs/ops.md"]]]);
  assert.match(g.dropped[0], /processes made .* its quote is not in the documents/);
  // plain texts still work (a caller that has no refs)
  assert.equal(gatePlanDraft([{ op: "add", section: "processes", item: { id: "g", kind: "backend", label: "G", serves: "s", cite: "keeps nothing itself" } }], ["The gateway keeps nothing itself."]).ops.length, 1);
  const sys = { version: "1", description: "A Flask API with a SQLite note store", drafted: true, edges: [], subsystems: [
    { id: "api", kind: "backend", label: "API", groundedIn: "a flask api" }, { id: "q", kind: "backend", label: "Queue", groundedIn: "a redis queue" },
  ] };
  assert.equal(enforceGrounding(sys, sys.description), 1);
  assert.deepEqual(sys.subsystems.map((s) => s.groundedIn), ["a flask api", null]);
});
