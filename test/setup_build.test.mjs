// THE BUILDING SEQUENCE (2026-10-27, PLAN-M-PLANFLOW C4: src/server/setup_build.ts):
// the setup's one step list carried past "a plan" through the architecture, the
// plan scope, the roadmap and the build, each step's state read from its own
// file. On a codebase it follows the setup and is offered, never demanded; with
// no code yet it leads and is counted, and the steps that read the code wait.
//
//   npm run test:setup-build
import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSteps } from "../src/server/setup_build.ts";
import { setupState } from "../src/server/setup_state.ts";
import { setupActions, runSetup } from "../src/server/setup_run.ts";
import { nowState } from "../src/server/now_state.ts";
import { saveScope } from "../src/server/plan_scope_store.ts";
import { persistBuildPlan } from "../src/server/build_plan.ts";
import { emptyPlan } from "../src/server/plan_store.ts";
import { setupText } from "../scripts/cli/setup.mjs";

actAsPerson(); // acts as a person
const plan0 = JSON.parse(readFileSync("test/fixtures/plan/map_demo/.vibegraph/plan.json", "utf-8"));
// the fixture's plan with nothing left to decide: its proposed process dropped, its proposed principle gone
const settled = { ...plan0, processes: plan0.processes.map((p) => ({ ...p, status: p.status === "proposed" ? "dropped" : p.status })), policies: plan0.policies.filter((p) => p.status !== "proposed") };
const none = { tools: [] };
const at = "2026-10-27T00:00:00.000Z";
const line = (id, kind, status) => ({ id, kind, text: `${kind} line ${id}`, cites: [], status, by: "model", at, ...(status === "agreed" ? { who: "Ben", via: "terminal" } : {}) });
const scope = (lines) => ({ version: "1", lines, hashes: {}, history: [] });
const stage = (id, status, extra = {}) => ({ id, capability: `build ${id}`, needs: [], groundedIn: null, status, ...extra });
const roadmap = (items) => ({ version: "1", description: "pump wear", drafted: false, ratifiedAt: at, items });

let base, n = 0;
before(() => { base = mkdtempSync(join(tmpdir(), "vg-setup-build-")); process.env.VG_CACHE_DIR = join(base, "cache"); });
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const project = (plan) => {
  const d = join(base, `p${n++}`);
  mkdirSync(join(d, ".vibegraph"), { recursive: true });
  if (plan) writeFileSync(join(d, ".vibegraph", "plan.json"), JSON.stringify(plan, null, 2) + "\n");
  return d;
};
const byId = (steps) => Object.fromEntries(steps.map((s) => [s.id, s]));
const states = (steps) => steps.map((s) => `${s.id}:${s.status}`);

test("on a codebase it follows the setup: each step waits for the one before, and one nobody started is offered, never next", () => {
  const empty = buildSteps(project(null));
  assert.deepEqual(states(empty), ["plan:optional", "architecture:later", "scope:later", "roadmap:later", "build:later"]);
  assert.ok(empty.every((s) => s.after && !s.core), "after the setup, not counted in it");
  assert.match(byId(empty).scope.facts[0], /after the architecture is agreed/);
  // a plan with an objective and no processes is a whole plan: the architecture is an offer
  const objectiveOnly = buildSteps(project(emptyPlan(plan0.objective)));
  assert.deepEqual(states(objectiveOnly).slice(0, 3), ["plan:done", "architecture:optional", "scope:later"]);
  // agreed processes: the scope is offered too, and Run all does not draft it unasked
  const d = project(settled);
  assert.deepEqual(states(buildSteps(d)), ["plan:done", "architecture:done", "scope:optional", "roadmap:later", "build:later"]);
  assert.match(byId(buildSteps(d)).architecture.facts[0], /2 process\(es\) agreed: api \(api\/\), forecaster \(worker\/\)/);
  assert.ok(!setupActions(setupState(d, { stack: none })).actions.some((a) => a.kind === "scope"));
});

test("each step's state follows its own file: processes, the scope, the roadmap, the stages", () => {
  const d = project(plan0);
  let s = byId(buildSteps(d));
  assert.equal(s.architecture.status, "waiting");
  assert.match(s.architecture.facts[0], /1 proposed process\(es\) wait for you: dashboard/);
  assert.deepEqual(s.architecture.now, { text: "Agree the planned architecture", panel: "plan" });
  writeFileSync(join(d, ".vibegraph", "plan.json"), JSON.stringify(settled, null, 2) + "\n");

  saveScope(d, scope([line("s1", "in", "proposed")]));
  s = byId(buildSteps(d));
  assert.equal(s.scope.status, "waiting");
  assert.deepEqual(s.scope.now, { text: "Agree the plan scope", panel: "roadmap" });
  assert.match(s.scope.facts[0], /1 line of the plan scope waits for you/);
  saveScope(d, scope([line("s1", "out", "agreed")]));
  assert.match(byId(buildSteps(d)).scope.now.text, /agree or add an "in" line/, "agreed lines but none says what is built");
  saveScope(d, scope([line("s1", "in", "agreed"), line("s2", "out", "agreed")]));
  s = byId(buildSteps(d));
  assert.equal(s.scope.status, "done");
  assert.deepEqual([s.roadmap.status, s.roadmap.now.panel], ["todo", "roadmap"], "an agreed scope is a person's intent: the roadmap is next");
  assert.equal(s.build.status, "later");

  const save = (items) => assert.ok(persistBuildPlan(d, roadmap(items)).plan);
  save([stage("a", "pending"), stage("b", "pending")]);
  s = byId(buildSteps(d));
  assert.match(s.roadmap.facts[0], /^2 stage\(s\), approved 2026-10-27/);
  assert.deepEqual([s.build.status, s.build.now.text], ["todo", "Run the roadmap"]);
  save([stage("a", "built"), stage("b", "pending")]);
  assert.deepEqual([byId(buildSteps(d)).build.now.text, byId(buildSteps(d)).build.facts[0]], ["Build the next stage", "1 of 2 stage(s) built"]);
  save([stage("a", "built"), stage("b", "failed", { failReason: "the floor is red" })]);
  s = byId(buildSteps(d));
  assert.equal(s.build.status, "waiting");
  assert.deepEqual(s.build.now, { text: "Stage b failed: build it with Claude Code, or mark it built", panel: "roadmap" });
  assert.match(s.build.facts.join("\n"), /stage b failed: the floor is red/);
  save([stage("a", "built"), stage("b", "skipped")]);
  s = byId(buildSteps(d));
  assert.deepEqual([s.build.status, s.build.facts[0]], ["done", "all 2 stage(s) built (1 skipped)"]);
});

test("with no code yet building leads and is counted; the steps that read the code come later", async () => {
  const d = project(null);
  const s = setupState(d, { stack: none, codeFiles: 0 });
  assert.deepEqual(s.steps.slice(0, 5).map((x) => x.id), ["plan", "architecture", "scope", "roadmap", "build"]);
  assert.deepEqual(s.steps.filter((x) => x.core).map((x) => x.id), ["plan", "architecture", "scope", "roadmap", "build", "hooks"]);
  assert.ok(s.steps.slice(0, 5).every((x) => !x.after), "the main path: no 'after the setup' line");
  for (const id of ["software", "groups", "brief", "rules", "direction"]) {
    const x = s.steps.find((y) => y.id === id);
    assert.deepEqual([x.status, x.core, x.facts[0]], ["later", false, "no code yet: this reads the code, so it comes once there is some"], id);
  }
  assert.deepEqual([s.done, s.of, s.next.id], [0, 6, "plan"]);
  assert.deepEqual(s.next.now, { text: "Describe what you want to build", panel: "describe" });
  assert.deepEqual(nowState(d, { stack: none, codeFiles: 0 }).next, { text: "Describe what you want to build", panel: "describe" });
  const pre = setupActions(s);
  assert.deepEqual(pre.actions.map((a) => a.key), [], "nothing reads code that is not there: no census, no groups");
  assert.ok(pre.waits.includes("Describe what you want to build (the describe bar)"));
  const text = setupText(s, d);
  assert.match(text, /^VibeGraph setup for .*: 0 of 6 steps done\. Next: A plan for what you build next\./);
  assert.match(text, /\[next\] 1\. A plan for what you build next \(to do\)/);
  assert.match(text, /\[later\] 2\. The architecture: the processes it is made of/);
  assert.doesNotMatch(text, /After the setup, not counted in it:\n\[[a-z ]+\] 1\./);

  // the processes agreed: Claude may draft the scope, the setup's Run takes it, and the roadmap waits on it
  writeFileSync(join(d, ".vibegraph", "plan.json"), JSON.stringify(settled, null, 2) + "\n");
  const t = setupState(d, { stack: none, codeFiles: 0 });
  assert.deepEqual(states(t.steps.slice(0, 5)), ["plan:done", "architecture:done", "scope:todo", "roadmap:later", "build:later"]);
  assert.equal(t.next.id, "scope");
  assert.deepEqual(setupActions(t).actions.map((a) => [a.key, a.spends]), [["scope", true]]);
  const calls = [];
  const no = () => { throw new Error("not this step"); };
  const r = await runSetup({
    state: () => setupState(d, { stack: none, codeFiles: 0 }),
    classify: no, software: no, groups: no, brief: no, rules: no, census: no,
    scope: async () => { calls.push("scope"); return { ok: true, detail: "4 lines proposed" }; },
    settle: async () => {}, step: () => {},
  });
  assert.deepEqual([r.ok, calls, r.ran], [true, ["scope"], [{ label: "Draft the plan scope", detail: "4 lines proposed" }]]);
  // the same plan on a codebase: offered, so the run leaves it
  assert.equal(setupState(d, { stack: none }).steps.find((x) => x.id === "scope").status, "optional");
});
