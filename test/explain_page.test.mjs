// E8 (PLAN-M-EXPLAIN.md, 2026-12-08): the Explain page, "how is this set up?"
// for a person who has not seen the code. Fixture
// test/fixtures/explain/explain_demo (a Python CLI with two model calls, a
// worker with one, two scheduled workflows, a cron line a script installs, a
// document with a goal and a governance table) and test/fixtures/plan/map_demo
// for the plan. Pinned: nine sections in the proposal's order, every line with
// its kind and the counts adding up; a section with nothing to say says so; a
// subsystem narrows the page and an unknown one names the real ones; a fact
// whose quoted words were edited is in brackets as STALE (acceptance test 3);
// an observation past its lifetime is OLD (test 4); the open plan's not-built
// items are PLANNED; the export writes explain.md, and explain.html with
// --architecture; the HTML loads nothing from outside.
//
//   npm run test:explain-page
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runExplain } from "../scripts/cli/explain.mjs";
import { runFact } from "../scripts/cli/facts.mjs";
import { recordObservation, saveObserved } from "../src/server/observed_store.ts";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";
import { buildExplain } from "../src/server/explain_page.ts";

const tmp = mkdtempSync(join(tmpdir(), "vg-explain-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const copy = (from = "test/fixtures/explain/explain_demo") => { const d = mkdtempSync(join(tmp, "p-")); cpSync(from, d, { recursive: true }); return d; };
const PERSON = { env: { NODE_TEST_CONTEXT: "1" } };
const DOC = "docs/architecture.md";
const T = new Date("2026-12-08T10:00:00Z");
const page = (root, extra = [], now = T) => {
  const r = runExplain(["--root", root, "--json", ...extra], { now });
  assert.equal(r.exitCode, 0, r.text);
  return JSON.parse(r.text);
};
const allLines = (s) => [...s.lines, ...(s.blocks ?? []).flatMap((b) => b.lines)];
const section = (p, id) => p.sections.find((s) => s.id === id);

function seeded() {
  const root = copy();
  assert.equal(runFact(["add", "Reviewers see only the records a person must decide", "--topic", "goal", "--doc", DOC, "--quote", "so that a reviewer sees only the ones a person must decide", "--root", root], PERSON).exitCode, 0);
  assert.equal(runFact(["add", "A person settles a disputed label", "--topic", "governance", "--doc", DOC, "--quote", "A disputed label | a person, in the review queue", "--root", root], PERSON).exitCode, 0);
  const r = recordObservation({ version: 1, observations: [] }, { fact: "the worker answers", command: "curl -s https://worker.example/health", result: "200" }, { by: "human" }, T);
  saveObserved(root, r.file);
  return root;
}

test("nine sections in the proposal's order; every line has a kind and the counts add up", () => {
  const p = page(seeded());
  assert.deepEqual(p.sections.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(p.sections.map((s) => s.id), ["for", "map", "where", "subsystems", "schedules", "models", "decides", "live", "planned"]);
  const lines = p.sections.flatMap(allLines);
  for (const l of lines) assert.ok(["DERIVED", "STATED", "PLANNED", "OBSERVED", "PROPOSED"].includes(l.kind), JSON.stringify(l));
  const sum = Object.values(p.counts).reduce((a, b) => a + b, 0);
  assert.equal(sum, lines.length);
  assert.equal(p.counts.STATED, 2);
  assert.equal(p.counts.OBSERVED, 1);
  // what each section was read from is said
  for (const s of p.sections) assert.ok(s.from.length > 0, s.id);
  assert.match(allLines(section(p, "for"))[0].text, /Reviewers see only/);
  assert.equal(allLines(section(p, "for"))[0].cite, '"so that a reviewer sees only the ones a person must decide" (docs/architecture.md:5)');
  assert.match(allLines(section(p, "decides"))[0].text, /A person settles a disputed label/);
  // model calls: three bind their reply (two Python, one worker), each cited to its line
  const models = allLines(section(p, "models"));
  assert.equal(models[0].text, "3 model call(s) bind their reply");
  assert.deepEqual(models.slice(1).map((l) => l.cite).sort(), ["app/classify.py:9", "app/review.py:12", "web/worker.js:6"]);
  // schedules: two workflows and a cron line a script installs
  const sched = allLines(section(p, "schedules"));
  assert.equal(sched.length, 3);
  assert.ok(sched.some((l) => /a cron line a script installs \(deploy\/setup\.sh\)/.test(l.text)));
  // subsystems by top folder, never the workflows folder
  assert.deepEqual(p.subsystems, ["app/", "deploy/", "web/"]);
  // nothing planned here, and the page says so rather than leaving it blank
  assert.equal(section(p, "planned").lines.length, 0);
  assert.equal(section(p, "planned").empty, "No plan.");
});

test("an empty project's sections say why they are empty", () => {
  const root = copy();
  const p = page(root);
  for (const id of ["for", "decides", "live", "planned"]) {
    assert.equal(allLines(section(p, id)).length, 0, id);
    assert.ok(section(p, id).empty, id);
  }
  const md = runExplain(["--root", root], { now: T }).text;
  assert.match(md, /## 8\. Live state\n\n_From: .*_\n\nNo observations recorded: nothing here says what is running now\./);
});

test("a subsystem narrows the page; an unknown one names the real ones", () => {
  const root = seeded();
  const p = page(root, ["--subsystem", "app"]);
  assert.equal(p.subsystem, "app/");
  const models = allLines(section(p, "models")).slice(1).map((l) => l.cite);
  assert.deepEqual(models.sort(), ["app/classify.py:9", "app/review.py:12"], "the worker's call is not app's");
  assert.equal(allLines(section(p, "schedules")).length, 0);
  assert.equal(section(p, "subsystems").blocks.length, 1);
  for (const l of section(p, "map").blocks.find((b) => b.title === "Hops")?.lines ?? []) assert.doesNotMatch(l.text, /GitHub Actions|worker/);
  const bad = runExplain(["--root", root, "--subsystem", "nowhere"], { now: T });
  assert.equal(bad.exitCode, 1);
  assert.equal(bad.text, "no subsystem nowhere: the subsystems are app/, deploy/, web/\n");
});

test("an edited quote is STALE and an old observation is OLD, both in brackets", () => {
  const root = seeded();
  const doc = join(root, DOC);
  writeFileSync(doc, readFileSync(doc, "utf8").replace("A disputed label | a person, in the review queue", "A disputed label | the model, on its own"));
  const later = new Date(T.getTime() + 30 * 86_400_000);
  const p = page(root, [], later);
  const gov = allLines(section(p, "decides"))[0];
  assert.match(gov.stale, /^STALE: /);
  const live = allLines(section(p, "live"))[0];
  assert.equal(live.old, true);
  assert.equal(live.stale, "OLD: past its 7-day lifetime, not current");
  const md = runExplain(["--root", root], { now: later }).text;
  assert.match(md, /- A person settles a disputed label — STATED · .* \*\*\[STALE: [^\]]+\]\*\*/);
  assert.match(md, /- the worker answers: .* — OBSERVED · o1, 2026-12-08 10:00 UTC \(30 days ago\), by a person \*\*\[OLD: past its 7-day lifetime, not current\]\*\*/);
});

test("the open plan: what is not built yet is PLANNED, with the plan's own words", () => {
  const p = page(copy("test/fixtures/plan/map_demo"));
  const s9 = allLines(section(p, "planned"));
  assert.ok(s9.length > 0);
  for (const l of s9) assert.ok(["PLANNED", "PROPOSED"].includes(l.kind));
  assert.ok(s9.some((l) => /not-built|not built/.test(l.text)), s9.map((l) => l.text).join("\n"));
  for (const l of s9.filter((l) => l.kind === "PLANNED")) assert.match(l.cite, /^\.vibegraph\/plan\.json /);
});

test("the export writes explain.md, and explain.html with --architecture; the HTML loads nothing from outside", () => {
  const root = seeded();
  exportKnowledge({ root, out: join(root, "k"), commit: "test" });
  assert.ok(existsSync(join(root, "k", "explain.md")));
  assert.ok(!existsSync(join(root, "k", "explain.html")), "the picture is opt-in");
  assert.match(readFileSync(join(root, "k", "README.md"), "utf8"), /\*\*How it is set up, for a person:\*\* `explain\.md`/);
  exportKnowledge({ root, out: join(root, "k2"), commit: "test", architecture: true });
  const html = readFileSync(join(root, "k2", "explain.html"), "utf8");
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<svg[\s>]/, "the map is drawn in the page");
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|@import|url\(\s*["']?https?:/i, "self-contained");
  for (const k of ["DERIVED", "STATED", "OBSERVED"]) assert.ok(html.includes(k), k);
  const cli = runExplain(["--root", root, "--html", "--out", join(root, "x.html")], { now: T });
  assert.match(cli.text, /^wrote .*x\.html: 9 sections, \d+ DERIVED, 2 STATED, 1 OBSERVED\n$/);
});

test("one use called from two places is said once by its literal name; a computed name is never matched", () => {
  const call = (file, line, name, nameFrom = null) => ({ file, line, fn: "module/f.fn", nodeId: "module/f.fn/body.assign", binding: name ? "forced-tool" : "json-schema", name, nameFrom, sentBy: null, readAt: null, host: null, model: null });
  const p = buildExplain({
    title: "t", files: ["tools/map.py", "deploy/worker.js", "tools/post.py", "deploy/post.js"], entryPoints: [], model: { nodes: [], edges: [], groups: [] },
    plan: null, rec: null, brief: null, facts: [], observed: { version: 1, observations: [] }, schedules: [], constraints: [],
    modelCalls: [call("tools/map.py", 9, "set_map_filters"), call("deploy/worker.js", 30, "set_map_filters"),
      call("tools/post.py", 5, null, 'SPEC["tool"]["function"]["name"]'), call("deploy/post.js", 7, null, "SPEC.tool.function.name")],
  }, { now: T });
  const head = allLines(section(p, "models"))[0].text;
  assert.equal(head, "4 model call(s) bind their reply; the same named schema or tool is bound at more than one site: `set_map_filters` at 2 sites (tools/map.py, deploy/worker.js)");
});
