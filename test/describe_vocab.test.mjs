// THE DESCRIBING VOCABULARY (2026-12-09, PLAN-M-EXPLAIN): every word that
// describes a system on the Explain page, the edge grammar and the map legend
// is a term of src/shared/describe-vocabulary.json, and every line carries its
// terms so two systems compare term by term. Pinned:
//   - the file is well formed: ids, words, definitions, a broader term that is
//     a comparison level of the same facet;
//   - every union the page reads is the vocabulary's facet, read from the TS
//     source and the schemas, so a new value in the code fails here before a
//     page could say it (`say` refuses a term the vocabulary does not hold);
//   - a cron expression's cadence term;
//   - a real page: every line's first term is its kind, every term is in the
//     vocabulary, section titles are the vocabulary's words;
//   - two profiles compare exactly where terms are equal, at the broader term
//     where they differ, and not at all across vocabulary versions;
//   - `explain --terms` and `explain --compare` from the command line.
//
//   npm run test:describe-vocab
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DESCRIBE_VOCABULARY, VocabError, broaderOf, isTerm, say, term, valueIds } from "../src/shared/describe_vocab.ts";
import { cadenceOf } from "../src/shared/cron_words.ts";
import { MARK_WORDS, channelTerms } from "../src/shared/edge_grammar.ts";
import { ARCH_CATEGORIES, ARCH_CATEGORY_LABEL } from "../src/shared/arch_protocol.ts";
import { GROUP_KINDS } from "../src/server/arch_store.ts";
import { FACT_TOPICS } from "../src/server/stated_facts.ts";
import { MODEL_BINDINGS } from "../src/server/model_calls.ts";
import { PLAN_SECTIONS } from "../src/shared/plan_types.ts";
import { CORE_BRIEF_VOCABULARY } from "../src/shared/brief_types.ts";
import { compareProfiles, comparisonMarkdown, profileOf, asProfile } from "../src/shared/describe_profile.ts";
import { runExplain } from "../scripts/cli/explain.mjs";
import { runFact } from "../scripts/cli/facts.mjs";
import { recordObservation, saveObserved } from "../src/server/observed_store.ts";

const tmp = mkdtempSync(join(tmpdir(), "vg-vocab-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const copy = (from) => { const d = mkdtempSync(join(tmp, "p-")); cpSync(from, d, { recursive: true }); return d; };
const T = new Date("2026-12-08T10:00:00Z");
const page = (root, extra = []) => { const r = runExplain(["--root", root, "--json", ...extra], { now: T }); assert.equal(r.exitCode, 0, r.text); return JSON.parse(r.text); };
const allLines = (s) => [...s.lines, ...(s.blocks ?? []).flatMap((b) => b.lines)];
const sorted = (xs) => [...xs].sort();

/** The string literals of `export type <name> = … ;` in a TS file, comments dropped. */
function unionOf(file, name) {
  const src = readFileSync(file, "utf8").split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
  const at = src.indexOf(`export type ${name} =`);
  assert.ok(at >= 0, `${name} in ${file}`);
  const body = src.slice(at, src.indexOf(";", at));
  return [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}
const schemaEnum = (file, find) => {
  const hits = [];
  const walk = (o) => { if (!o || typeof o !== "object") return; if (Array.isArray(o.enum) && find(o.enum)) hits.push(o.enum); for (const v of Object.values(o)) walk(v); };
  walk(JSON.parse(readFileSync(file, "utf8")));
  assert.ok(hits.length, `an enum in ${file}`);
  return hits[0];
};

test("the vocabulary is well formed: ids, words, definitions, broader terms", () => {
  for (const [f, facet] of Object.entries(DESCRIBE_VOCABULARY.facets)) {
    assert.ok(facet.words && facet.definition, f);
    const ids = Object.keys(facet.terms);
    assert.ok(ids.length > 0, f);
    const words = new Set();
    for (const [id, t] of Object.entries(facet.terms)) {
      assert.match(id, /^[a-z][a-z0-9_.-]*$/, `${f}:${id}`);
      assert.ok(t.words?.trim() && t.definition?.trim(), `${f}:${id} has words and a definition`);
      assert.ok(!words.has(t.words), `${f}: "${t.words}" names two terms`);
      words.add(t.words);
      if (t.broader) {
        assert.ok(facet.terms[t.broader], `${f}:${id} broader ${t.broader} is a term of ${f}`);
        assert.equal(facet.terms[t.broader].abstract, true, `${f}:${t.broader} is a comparison level`);
        assert.equal(broaderOf(`${f}:${id}`), `${f}:${t.broader}`);
      }
      assert.ok(!(t.abstract && t.broader), `${f}:${id}: one level of broader terms`);
    }
  }
  assert.throws(() => say("protection", "quantum"), VocabError);
  assert.throws(() => term("nope", "x"), VocabError);
  assert.equal(isTerm("protection:tls"), true);
  assert.equal(isTerm("protection:quantum"), false);
  assert.equal(isTerm("constructor:x"), false);
});

test("every union the page reads is a facet of the vocabulary, read from the source and the schemas", () => {
  const pin = (facet, ids, why) => assert.deepEqual(sorted(valueIds(facet)), sorted(ids), `${facet} = ${why}`);
  pin("edge-status", unionOf("src/shared/edge_grammar.ts", "EdgeStatus"), "EdgeStatus");
  pin("protection", unionOf("src/shared/edge_grammar.ts", "Protection"), "Protection");
  pin("interaction", unionOf("src/shared/edge_grammar.ts", "Interaction"), "Interaction");
  pin("check", unionOf("src/shared/edge_grammar.ts", "Check"), "Check");
  pin("model-binding", unionOf("src/server/model_calls.ts", "ModelBinding"), "ModelBinding");
  pin("model-binding", MODEL_BINDINGS, "MODEL_BINDINGS");
  pin("schedule-source", [...unionOf("src/server/schedules.ts", "ScheduleSource"), "script"], "ScheduleSource and a script's cron line");
  pin("cadence", unionOf("src/shared/cron_words.ts", "Cadence"), "Cadence");
  pin("plan-verdict", unionOf("src/shared/plan_types.ts", "PlanVerdict"), "PlanVerdict");
  pin("plan-item", PLAN_SECTIONS, "PLAN_SECTIONS");
  pin("kind", unionOf("src/server/explain_page.ts", "ExplainKind").map((k) => k.toLowerCase()), "ExplainKind");
  pin("fact-topic", FACT_TOPICS, "FACT_TOPICS");
  pin("part", ARCH_CATEGORIES, "ARCH_CATEGORIES");
  pin("part", schemaEnum("schemas/arch_model.schema.json", (e) => e.includes("frontend") && e.includes("stdlib")), "the map schema's Category");
  pin("hop", schemaEnum("schemas/arch_model.schema.json", (e) => e.includes("http") && e.includes("uses")), "the map schema's edge kind");
  pin("place", [...GROUP_KINDS, "store"], "GROUP_KINDS and a planned store");
  pin("entry", schemaEnum("schemas/project_ir.schema.json", (e) => e.includes("public_api")), "the project IR's entry-point kinds");
  pin("freshness", ["fresh", "stale", "gone", "old"], "a fact's state and an observation's age");
  pin("actor", ["human", "agent"], "Observation.by");
  // the Brief's core words are terms; the legend's words and the marks read the vocabulary
  for (const f of ["function", "method", "feature"]) assert.deepEqual(sorted(valueIds(f)), sorted(Object.keys(CORE_BRIEF_VOCABULARY[f])));
  for (const c of ARCH_CATEGORIES) assert.equal(ARCH_CATEGORY_LABEL[c], say("part", c));
  for (const m of Object.values(MARK_WORDS)) assert.equal(m.words, DESCRIBE_VOCABULARY.facets[m.term.split(":")[0]].terms[m.term.split(":")[1]].words);
  // 22 since 2026-12-09: a PARTIAL check (held at only some call sites) is its own mark
  assert.equal(Object.keys(MARK_WORDS).length, 22, "every mark of the edge grammar");
  assert.deepEqual(channelTerms({ status: { value: "built", kind: "DERIVED", evidence: "x" }, protection: { value: "tls", kind: "DERIVED", evidence: "x" }, interaction: { value: "stream", kind: "DERIVED", evidence: "x", opener: "a", schedule: "hourly" }, checks: [{ value: "auth", kind: "DERIVED", evidence: "x" }], alarm: "y" }),
    ["edge-status:built", "protection:tls", "interaction:stream", "interaction:schedule", "check:auth", "check:alarm"]);
});

test("a cron expression's cadence: how often on a day it runs, then which days", () => {
  const table = {
    "* * * * *": "every-minute", "*/15 * * * *": "every-few-minutes", "12,27,42,57 * * * *": "every-few-minutes", "7 * * * *": "hourly",
    "0 9,17 * * *": "several-times-a-day", "0 */6 * * *": "several-times-a-day", "0 3 * * *": "daily", "0 1 * * 0": "weekly", "0 8 * * 1-5": "weekly",
    "0 1 1 * *": "monthly", "0 1 1 1 *": "yearly", "@reboot": "at-boot", "@hourly": "hourly", "0 1 1 * 1": "unread", "nonsense": "unread",
  };
  for (const [expr, want] of Object.entries(table)) assert.equal(cadenceOf(expr), want, expr);
  assert.equal(broaderOf(term("cadence", "hourly")), "cadence:sub-daily");
});

function seeded() {
  const root = copy("test/fixtures/explain/explain_demo");
  const DOC = "docs/architecture.md";
  assert.equal(runFact(["add", "Reviewers see only the records a person must decide", "--topic", "goal", "--doc", DOC, "--quote", "so that a reviewer sees only the ones a person must decide", "--root", root], { env: { NODE_TEST_CONTEXT: "1" } }).exitCode, 0);
  const r = recordObservation({ version: 1, observations: [] }, { fact: "the worker answers", command: "curl -s https://worker.example/health", result: "200" }, { by: "human" }, T);
  saveObserved(root, r.file);
  return root;
}

test("a real page: every line starts with its kind's term, every term is in the vocabulary", () => {
  const pages = [page(seeded()), page(copy("test/fixtures/plan/map_demo"))];
  const facets = new Set();
  for (const p of pages) {
    assert.equal(p.vocabulary, DESCRIBE_VOCABULARY.version);
    for (const s of p.sections) {
      assert.equal(s.term, `section:${s.id}`);
      assert.equal(s.title, say("section", s.id));
      for (const l of allLines(s)) {
        assert.equal(l.terms[0], `kind:${l.kind.toLowerCase()}`, JSON.stringify(l));
        for (const t of l.terms) { assert.ok(isTerm(t), `${t} on "${l.text}"`); facets.add(t.split(":")[0]); }
        if (l.stale) assert.ok(l.terms.some((t) => t.startsWith("freshness:") && t !== "freshness:fresh"), l.text);
      }
    }
  }
  // the fixtures reach the facets the page describes with
  for (const f of ["kind", "fact-topic", "freshness", "actor", "cadence", "schedule-source", "model-binding", "entry", "plan-item", "plan-verdict", "build-status"]) assert.ok(facets.has(f), `a line carries a ${f} term`);
  const sch = pages[0].sections.find((s) => s.id === "schedules").lines;
  assert.ok(sch.some((l) => l.terms.includes("cadence:every-few-minutes") && l.terms.includes("schedule-source:workflow")), JSON.stringify(sch));
  assert.ok(sch.some((l) => l.terms.includes("schedule-source:script") && /a cron line a script installs \(deploy\/setup\.sh\)/.test(l.text)), JSON.stringify(sch));
  // each thing carries its terms once: a count is a number of things, not of mentions
  const prof = profileOf(pages[0]);
  const sum = (facet) => Object.entries(prof.terms).filter(([t]) => t.startsWith(`${facet}:`)).reduce((k, [, n]) => k + n, 0);
  assert.equal(sum("schedule-source"), sch.length, "one source per schedule");
  assert.equal(sum("cadence"), sch.length, "one cadence per schedule");
  assert.equal(sum("model-binding"), pages[0].sections.find((s) => s.id === "models").lines.length - 1, "one binding per model call, none on the head line");
  // a plan item is said in the singular from the vocabulary ("process", never "processe")
  const planned = pages[1].sections.find((s) => s.id === "planned").lines.map((l) => l.text).join("\n");
  assert.doesNotMatch(planned, /\bprocesse\b|\bboundarie\b|\bpolicie\b/, planned);
});

test("two profiles compare exactly, then at the broader term, never across versions", () => {
  const mk = (title, terms) => ({ title, subsystem: null, at: T.toISOString(), vocabulary: "1", sections: [{ lines: terms.map((t) => ({ terms: t })) }] });
  const a = profileOf(mk("alpha", [["kind:derived", "cadence:hourly", "schedule-source:workflow"], ["kind:derived", "protection:tls", "edge-status:built"]]));
  const b = profileOf(mk("beta", [["kind:derived", "cadence:several-times-a-day", "schedule-source:workflow"], ["kind:stated", "protection:mtls", "edge-status:built"]]));
  assert.deepEqual(a.broader, { "cadence:sub-daily": 1, "protection:encrypted": 1 });
  const c = compareProfiles(a, b);
  const f = (id) => c.facets.find((x) => x.facet === id);
  assert.deepEqual(f("schedule-source").both, ["schedule-source:workflow"]);
  assert.deepEqual(f("cadence").onlyA, ["cadence:hourly"]);
  assert.deepEqual(f("cadence").broadBoth, ["cadence:sub-daily"]);
  assert.deepEqual(f("protection").broadBoth, ["protection:encrypted"]);
  assert.deepEqual(c.facets.slice(-1)[0].facet, "kind", "where lines come from is compared last");
  const md = comparisonMarkdown(c, a, b);
  assert.match(md, /At the broader term, both: more than once a day \(`cadence:sub-daily`\) 1 \/ 1/);
  assert.match(md, /Both: a GitHub Actions workflow \(`schedule-source:workflow`\) 1 \/ 1/);
  assert.match(compareProfiles(a, { ...b, vocabulary: "2" }).error, /do not compare/);
  assert.throws(() => profileOf(mk("bad", [["kind:derived", "cadence:fortnightly"]])), /not a term/);
  assert.match(asProfile({ vocabulary: "1", terms: { "x:y": 1 } }).error, /not terms/);
});

test("`explain --terms` and `explain --compare` from the command line", () => {
  const root = seeded();
  const r = runExplain(["--root", root, "--terms"], { now: T });
  assert.equal(r.exitCode, 0, r.text);
  const prof = JSON.parse(r.text);
  assert.equal(prof.vocabulary, "1");
  assert.ok(prof.terms["schedule-source:workflow"] >= 1, r.text);
  const saved = join(tmp, "other-terms.json");
  writeFileSync(saved, JSON.stringify({ ...prof, system: "other" }));
  const cmp = runExplain(["--root", root, "--compare", saved], { now: T });
  assert.equal(cmp.exitCode, 0, cmp.text);
  assert.match(cmp.text, /# explain_demo|# p-\w+ and other, compared/);
  assert.doesNotMatch(cmp.text, /- Only /, "a system compared with its own terms has nothing on one side only");
  writeFileSync(saved, JSON.stringify({ hello: 1 }));
  assert.equal(runExplain(["--root", root, "--compare", saved], { now: T }).exitCode, 2);
  assert.equal(runExplain(["--root", root, "--terms", "--json"], { now: T }).exitCode, 2);
});
