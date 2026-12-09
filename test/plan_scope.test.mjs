// The plan scope (2026-10-27, PLAN-M-PLANFLOW C1; Ben: "scope should be agreed
// before the roadmap"): the draft's gate, a person's decisions, the hard gate a
// roadmap draft passes, staleness, the inbox door, and what an agreed scope
// changes in the roadmap's prompt and check. The plan is
// test/fixtures/plan/map_demo's (api, forecaster, dashboard; b1–b3; sqlite3).

import { actAsPerson } from "./helpers/person.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseScopeReply, buildScopePrompt, scopeFacts } from "../src/server/plan_scope_draft.ts";
import { proposeScope, decideScope, addScopeLine, editScopeLine, saveScope, loadScope, scopeGate, scopeWithStaleness, scopeForRoadmap } from "../src/server/plan_scope_store.ts";
import { scopeState } from "../src/shared/plan_scope_types.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { buildPrompt } from "../src/server/build_plan_draft.ts";
import { checkRoadmap } from "../src/server/roadmap_check.ts";
import { toSystemPlan } from "../src/server/plan_store.ts";
import { runPlanScope } from "../scripts/cli/plan_scope.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { planScopeTool } from "../src/server/plan_scope_server.ts";
import { planForPrompt } from "../scripts/cli/plan_context.mjs";
import { DELIVERY_KEYS } from "../scripts/cli/hooks.mjs";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

actAsPerson(); // these tests act as a person; an agent's steps set a mark themselves

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "fixtures/plan/map_demo");
const plan = JSON.parse(readFileSync(join(FIXTURE, ".vibegraph/plan.json"), "utf-8"));
const facts = (entries) => ({ cites: new Map(entries), code: new Map(), legacy: new Map(), text: "", anchorAt: undefined });
const F = facts([["plan:objective", "Forecast pump wear"], ["rule:c1", "only the API writes readings"]]);
const person = { who: "Ben", via: "viewer", as: "person" };
const copy = () => { const d = mkdtempSync(join(tmpdir(), "vg-scope-")); cpSync(FIXTURE, d, { recursive: true }); return d; };

test("the draft's gate: citations it was not shown are dropped, planned ids checked, limits and repeats refused", () => {
  const reply = JSON.stringify({ lines: [
    { kind: "in", text: "readings stored through the API", cites: ["plan:objective", "nope:1"], plan: ["api", "ghost"] },
    { kind: "out", text: "a mobile app", cites: [] },
    { kind: "sideways", text: "x", cites: [] },
    { kind: "done-when", text: "x".repeat(201), cites: [] },
    { kind: "in", text: "readings stored through the API", cites: [] },
  ], omitted: ["pricing"] });
  const r = parseScopeReply(reply, F, plan, { model: "test" });
  assert.equal(r.draft.lines.length, 2);
  assert.deepEqual(r.draft.lines[0], { kind: "in", text: "readings stored through the API", cites: ["plan:objective"], plan: ["api"], dropped: ["nope:1"] });
  assert.deepEqual(r.draft.lines[1].cites, [], "a line with no valid citation is kept, as INFERRED");
  assert.deepEqual(r.draft.refused.map((x) => x.reason), ["ghost is not a planned item", "kind must be in|out|done-when|assumes", "over 200 characters", "repeats a line the scope already holds"]);
  assert.ok(r.draft.hashes["plan:objective"], "a kept citation is hashed, so the line can go stale");
  assert.deepEqual(r.draft.omitted, ["pricing"]);
  assert.match(parseScopeReply("not json", F, plan, { model: "t" }).error, /not JSON/);
});

test("the prompt carries what VibeGraph holds and the agreed lines as settled", () => {
  const scope = { version: "1", hashes: {}, history: [], lines: [{ id: "s1", kind: "in", text: "forecasts on a page", cites: [], status: "agreed", by: "person", at: "x" }] };
  const p = buildScopePrompt({ ...F, text: "FACTS-PACK" }, ["plan:description: d"], plan, scope);
  assert.match(p, /ratified software specs, stated rules, stated groups/);
  assert.match(p, /UNKNOWN, or an open question, is an `assumes` line/);
  assert.match(p, /AGREED LINES[\s\S]*- in: forecasts on a page/);
  assert.match(p, /PLANNED ITEM IDS \(for `plan`\): api \(process\)/);
  assert.match(p, /FACTS-PACK/);
  // a project with no code yet has no map: the facts are read without one
  const { facts: real, plan: loaded } = scopeFacts(FIXTURE, null);
  assert.ok(real.cites.size > 0 && loaded, "the plan alone gives citable facts");
});

test("only agreed scope opens the roadmap: none, proposed, agreed; an agent's line or edit closes it again", () => {
  const now = new Date("2026-10-27T10:00:00Z");
  assert.equal(scopeState(null).state, "none");
  let s = proposeScope(null, { lines: [{ kind: "in", text: "the API", cites: ["plan:objective"] }, { kind: "out", text: "auth", cites: [] }], hashes: { "plan:objective": "h" }, basis: {}, codeHashes: {}, anchors: {}, model: "m", refused: [], omitted: [] }, now);
  assert.deepEqual(s.lines.map((l) => [l.id, l.status, l.by]), [["s1", "proposed", "model"], ["s2", "proposed", "model"]]);
  assert.equal(scopeState(s).state, "proposed");
  s = decideScope(s, "s1", "agree", person, now).scope;
  assert.equal(scopeState(s).state, "proposed", "s2 still waits");
  s = decideScope(s, "all", "agree", person, now).scope;
  assert.equal(scopeState(s).state, "agreed");
  assert.deepEqual(s.lines.map((l) => [l.who, l.via]), [["Ben", "viewer"], ["Ben", "viewer"]]);
  assert.equal(scopeState(decideScope(s, "s1", "drop", person, now).scope).state, "proposed", "no agreed `in` line left");
  assert.equal(scopeState(addScopeLine(s, { kind: "assumes", text: "sqlite is enough" }, person, now).scope).state, "agreed", "a person's own line is agreed as written");
  assert.equal(scopeState(addScopeLine(s, { kind: "assumes", text: "sqlite is enough" }, { who: "claude", as: "agent" }, now).scope).state, "proposed", "an agent's waits");
  assert.equal(scopeState(editScopeLine(s, "s1", "the API, versioned", { who: "claude", as: "agent" }, now).scope).state, "proposed");
  assert.match(addScopeLine(s, { kind: "nope", text: "x" }, person).error, /kind must be/);
  // a new draft replaces the earlier draft's PROPOSED lines, never the agreed ones
  const again = proposeScope(s, { lines: [{ kind: "done-when", text: "a test", cites: [] }], hashes: {}, basis: {}, codeHashes: {}, anchors: {}, model: "m", refused: [], omitted: [] }, now);
  assert.deepEqual(again.lines.map((l) => [l.id, l.status]), [["s1", "agreed"], ["s2", "agreed"], ["s3", "proposed"]]);
});

test("the hard gate on disk, and the agreed scope in the roadmap's prompt", () => {
  const root = copy();
  try {
    assert.match(scopeGate(root).why, /Agree the plan scope before drafting a roadmap: no plan scope yet/);
    let s = proposeScope(null, { lines: [{ kind: "in", text: "the readings API", cites: [] }, { kind: "done-when", text: "a reading round-trips", cites: [] }], hashes: {}, basis: {}, codeHashes: {}, anchors: {}, model: "m", refused: [], omitted: [] });
    saveScope(root, s);
    assert.match(scopeGate(root).why, /2 lines of the plan scope wait for you/);
    saveScope(root, decideScope(s, "all", "agree", person).scope);
    assert.deepEqual(scopeGate(root), { ok: true });
    const lines = scopeForRoadmap(loadScope(root));
    assert.deepEqual(lines.slice(1), ["  - IN: the readings API", "  - DONE-WHEN: a reading round-trips"]);
    assert.match(buildPrompt(toSystemPlan(plan), undefined, plan, lines), /Agreed plan scope[\s\S]*DONE-WHEN: a reading round-trips/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a line goes stale when what it cites changes", () => {
  const d = parseScopeReply(JSON.stringify({ lines: [{ kind: "in", text: "only the API writes readings", cites: ["rule:c1"] }] }), F, plan, { model: "m" }).draft;
  const s = decideScope(proposeScope(null, d), "all", "agree", person).scope;
  assert.equal(scopeWithStaleness(s, F).lines[0].stale, undefined);
  const moved = scopeWithStaleness(s, facts([["plan:objective", "Forecast pump wear"], ["rule:c1", "the API and the worker write readings"]]));
  assert.deepEqual(moved.lines[0].stale, ["rule:c1"]);
  assert.equal(scopeState(moved).stale, 1);
  assert.equal(scopeState(moved).state, "agreed", "stale is said, not a reason to block");
});

test("the inbox lists each proposed line; a decision through it records who and the door", () => {
  const root = copy();
  try {
    saveScope(root, proposeScope(null, { lines: [{ kind: "in", text: "the readings API", cites: ["plan:objective"] }, { kind: "out", text: "auth", cites: [] }], hashes: {}, basis: {}, codeHashes: {}, anchors: {}, model: "m", refused: [], omitted: [] }));
    const items = buildInbox(root).filter((i) => i.kind === "plan-scope");
    assert.deepEqual(items.map((i) => i.id), ["plan-scope:s1", "plan-scope:s2"]);
    assert.match(items[0].title, /plan scope \(PROPOSED\), in scope: the readings API/);
    assert.match(items[1].detail[0], /INFERRED/);
    assert.equal(decideInbox(root, "plan-scope:s1", "agree", { who: "Ben", via: "pane" }).ok, true);
    assert.equal(decideInbox(root, "plan-scope:s2", "reject", { who: "Ben", via: "pane" }).ok, true);
    const s = loadScope(root);
    assert.deepEqual(s.lines.map((l) => [l.status, l.who, l.via]), [["agreed", "Ben", "pane"], ["dropped", "Ben", "pane"]]);
    assert.equal(scopeState(s).state, "agreed");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the roadmap check reads the agreed scope: OUT by id, IN and DONE WHEN reached by a word-match guess", () => {
  const scope = [
    { id: "s1", kind: "in", text: "the forecast worker", plan: ["forecaster"] },
    { id: "s2", kind: "out", text: "the dashboard page", plan: ["dashboard"] },
    { id: "s3", kind: "done-when", text: "pump alerts reach operators by email" },
  ];
  const r = checkRoadmap({
    roadmap: { description: "Forecast pump wear. A dashboard page shows it.", items: [
      { id: "w", capability: "the forecaster job", needs: [], groundedIn: null, builds: ["forecaster"], status: "pending" },
      { id: "d", capability: "a page", needs: [], groundedIn: null, builds: ["dashboard"], status: "pending" },
    ] },
    plan, scope, specs: [], rules: [], tools: [], functions: [], files: [], languages: { Python: 2 }, envDeclared: [],
  });
  const flags = r.flags.filter((f) => f.check === "scope");
  assert.deepEqual(flags.map((f) => [f.stage, f.level]), [["d", "warn"], [null, "note"]]);
  assert.match(flags[0].text, /builds dashboard, which the agreed plan scope puts out of scope \(s2/);
  assert.match(flags[1].text, /no stage seems to reach the agreed DONE WHEN line s3/);
  assert.equal(r.flags.some((f) => f.check === "description" && /dashboard page/.test(f.text)), false, "a sentence an OUT line answers is not a gap");
});

test("the CLI: show, a person's line agreed, an agent's proposed, a saved draft, and no agreeing under Claude's mark", () => {
  const root = copy();
  try {
    const run = (...a) => runPlanScope([...a, "--root", root]);
    assert.match(run("show").text, /No plan scope yet/);
    assert.match(run("add", "in", "the readings API").text, /added s1; the plan scope is agreed: a roadmap may be drafted/);
    assert.match(run("add", "out", "user accounts", "--as", "agent").text, /proposed s2; the plan scope is not agreed yet/);
    assert.equal(JSON.parse(run("show", "--json").text).state, "proposed");
    assert.match(run("agree", "all").text, /agreed s2/);
    assert.deepEqual(loadScope(root).lines.map((l) => [l.status, l.via]), [["agreed", "terminal"], ["agreed", "terminal"]]);
    // a draft read from a saved reply spends nothing and lands PROPOSED
    const reply = join(root, "reply.txt");
    writeFileSync(reply, JSON.stringify({ lines: [{ kind: "done-when", text: "a reading round-trips through the API", cites: ["plan:objective"] }] }));
    const d = run("draft", "--reply", reply);
    assert.equal(d.exitCode, 0, d.text);
    assert.match(d.text, /1 line\(s\) proposed; a person agrees each/);
    assert.match(run("draft", "--dry-run").text, /dry run: nothing spent[\s\S]*drafting the PLAN SCOPE[\s\S]*AGREED LINES/);
    // agreeing is a person's step: refused when Claude Code runs the CLI
    assert.equal(personOnlyStep("plan", ["scope", "agree", "all"]), "plan scope agree");
    assert.equal(personOnlyStep("plan", ["scope", "add", "in", "x"]), null);
    const env = { ...process.env, CLAUDECODE: "1" };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(here, "../scripts/cli/main.mjs"), "plan", "scope", "agree", "all", "--root", root], { env, encoding: "utf-8" });
    assert.notEqual(r.status, 0, r.stdout);
    assert.equal(loadScope(root).lines.find((l) => l.id === "s3").status, "proposed", "nothing agreed under Claude's mark");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("MCP vibegraph_plan_scope reads the scope and proposes; what it writes waits for a person", () => {
  const root = copy();
  let changed = 0;
  const ctx = { root: () => root, model: () => null, claudeAvailable: () => false, run: async () => null, modelLabel: () => "m", who: () => "Ben", changed: () => { changed++; } };
  try {
    assert.match(planScopeTool(ctx, {}).text, /No plan scope yet/);
    const r = planScopeTool(ctx, { kind: "out", text: "a mobile app", plan: ["dashboard", "ghost"] });
    assert.match(r.text, /proposed s1 \(dropped ghost: not planned items\)\. It waits for the person/);
    const l = loadScope(root).lines[0];
    assert.deepEqual([l.status, l.by, l.plan], ["proposed", "agent", ["dashboard"]]);
    assert.equal(changed, 1);
    assert.match(planScopeTool(ctx, {}).text, /PROPOSED by agent/);
    assert.match(planScopeTool(ctx, { kind: "nope", text: "x" }).error, /kind must be/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a hooked session is sent the agreed scope with the plan, once, again when it changes, and after a compaction", () => {
  const root = copy();
  try {
    saveScope(root, addScopeLine(null, { kind: "in", text: "the readings API" }, person).scope);
    const state = {};
    assert.match(planForPrompt(root, state), /Agreed plan scope \(\.vibegraph\/plan-scope\.json[^)]*\): IN: the readings API/);
    assert.doesNotMatch(planForPrompt(root, state) ?? "", /Agreed plan scope/, "not twice");
    saveScope(root, addScopeLine(loadScope(root), { kind: "out", text: "user accounts" }, person).scope);
    assert.match(planForPrompt(root, state), /IN: the readings API \| OUT: user accounts/, "again when it changes");
    assert.ok(DELIVERY_KEYS.includes("scopeKey"));
    for (const k of DELIVERY_KEYS) delete state[k];
    assert.match(planForPrompt(root, state), /Agreed plan scope/, "a compaction resets what was sent");
    // a proposed line is not the person's scope: never sent
    saveScope(root, addScopeLine(loadScope(root), { kind: "assumes", text: "sqlite is enough" }, { who: "a", as: "agent" }).scope);
    assert.doesNotMatch(planForPrompt(root, {}) ?? "", /sqlite is enough/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the export writes plan-scope.md and names it in the README", () => {
  const root = copy();
  const out = join(root, "export");
  try {
    saveScope(root, addScopeLine(null, { kind: "in", text: "the readings API" }, person).scope);
    exportKnowledge({ root, out, commit: "t" });
    assert.ok(existsSync(join(out, "plan-scope.md")));
    assert.match(readFileSync(join(out, "plan-scope.md"), "utf-8"), /# Plan scope[\s\S]*\*\*Agreed\*\*[\s\S]*\*\*s1\*\* the readings API/);
    assert.match(readFileSync(join(out, "README.md"), "utf-8"), /\*\*The plan scope:\*\* `plan-scope\.md`.*1 agreed, 0 waiting/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
