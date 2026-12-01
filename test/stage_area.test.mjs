// What a roadmap stage builds (2026-10-27, PLAN-M-PLANFLOW C3): the `builds`
// field, its area read from the plan, the drafter's gate, the roadmap check,
// the Agent Manager's end-of-run chip, and the stage chip on the map. The plan
// is test/fixtures/plan/map_demo's: api (api/), forecaster (worker/),
// dashboard (web/, proposed); boundaries b1 api→sqlite3, b2 forecaster→sqlite3,
// b3 dashboard→api; the tool sqlite3.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { stageArea, gateBuilds, stageAreaGate, buildablePromptLines } from "../src/server/stage_area.ts";
import { validateBuildPlan } from "../src/server/build_plan.ts";
import { buildPrompt } from "../src/server/build_plan_draft.ts";
import { checkRoadmap } from "../src/server/roadmap_check.ts";
import { roadmapCheckFor } from "../src/server/roadmap_check_server.ts";
import { toSystemPlan } from "../src/server/plan_store.ts";
import { planModel } from "../src/webview/system/arch_plan.ts";
import { planChipTexts } from "../src/webview/system/archLayout.ts";

const here = dirname(fileURLToPath(import.meta.url));
const plan = JSON.parse(readFileSync(join(here, "fixtures/plan/map_demo/.vibegraph/plan.json"), "utf-8"));
const stage = (id, builds, extra = {}) => ({ id, capability: `build ${id}`, needs: [], groundedIn: null, status: "pending", ...(builds ? { builds } : {}), ...extra });
const roadmap = (...items) => ({ version: "1", description: "Forecast pump wear from readings.", items, drafted: true });

test("a stage's area comes from the plan: a process's folder, a boundary through its from end, a thread through its process", () => {
  const a = stageArea(["api", "b2", "POST /readings", "sqlite3", "nope"], plan);
  assert.deepEqual(a.paths, ["api/", "worker/"]);
  assert.deepEqual(a.unplaced, ["sqlite3"], "a tool's code lives nowhere in the project");
  assert.deepEqual(a.unknown, ["nope"]);
  assert.deepEqual(stageArea(undefined, plan), { paths: [], unplaced: [], unknown: [] });
  assert.deepEqual(stageArea(["api"], null).unknown, ["api"], "no plan: nothing it names is held");
});

test("builds is optional, a short list of ids; the drafter is shown what to name and its unknown ids are dropped", () => {
  assert.equal(validateBuildPlan(roadmap(stage("s1", ["api"]), stage("s2"))), null);
  assert.match(validateBuildPlan(roadmap(stage("s1", "api"))), /builds must be/);
  assert.match(validateBuildPlan(roadmap(stage("s1", [""]))), /builds must be/);
  assert.match(validateBuildPlan(roadmap(stage("s1", Array.from({ length: 13 }, (_, i) => `x${i}`)))), /builds must be/);

  const r = roadmap(stage("s1", ["api", "made-up", "api"]), stage("s2", ["made-up"]));
  assert.equal(gateBuilds(r, plan), 3, "two unknown ids and one repeat");
  assert.deepEqual(r.items[0].builds, ["api"]);
  assert.equal("builds" in r.items[1], false, "nothing left: the field goes, rather than an empty claim");

  const prompt = buildPrompt(toSystemPlan(plan), undefined, plan);
  assert.match(prompt, /"builds"/);
  assert.match(prompt, /- api \(process\): code under api\//);
  assert.match(prompt, /- b2 \(boundary\): code under worker\//);
  assert.ok(buildablePromptLines(plan).some((l) => l.includes("sqlite3 (tool)") && !l.includes("code under")));
  assert.doesNotMatch(buildPrompt(toSystemPlan(plan)), /builds/, "with no plan to name from, nothing is asked");
});

test("the roadmap check says what a stage's builds cannot give", () => {
  const input = (items) => ({ roadmap: roadmap(...items), plan, specs: [], rules: [], tools: [], functions: [], files: [], languages: { Python: 3 }, envDeclared: [] });
  const flags = checkRoadmap(input([stage("s1"), stage("s2", ["gone"]), stage("s3", ["sqlite3"]), stage("s4", ["api"])])).flags.filter((f) => f.check === "builds");
  assert.deepEqual(flags.map((f) => [f.stage, f.level]), [["s1", "note"], ["s2", "warn"], ["s3", "note"]]);
  assert.match(flags[0].text, /says nothing about what it builds/);
  assert.match(flags[1].text, /gone, which the plan does not hold/);
  assert.match(flags[2].text, /none says where its code lives/);
  assert.equal(checkRoadmap({ ...input([stage("s1")]), plan: null }).flags.some((f) => f.check === "builds"), false, "no plan: nothing to name");

  // the panel's roadmap reaches the check through a validator that rebuilt
  // each stage field by field, and it dropped `builds` on the way
  const viaServer = roadmapCheckFor(roadmap(stage("s4", ["api"]), stage("s5", ["gone"])), {
    root: join(here, "fixtures/plan/map_demo"), files: {}, languageOf: () => null, tools: [],
  });
  const fromServer = viaServer.flags.filter((f) => f.check === "builds").map((f) => [f.stage, f.level]);
  assert.deepEqual(fromServer, [["s5", "warn"]], "s4 said what it builds; s5 named an id the plan does not hold");
});

test("the end of a stage's run: inside its area, outside it, or no area to check against", () => {
  const r = roadmap(stage("s1", ["api"]), stage("s2"), stage("s3", ["sqlite3"]));
  const inside = stageAreaGate("s1", r, plan, ["api/app.py", "api/routes.py"]);
  assert.equal(inside.ok, true);
  assert.equal(inside.source, "verified");
  assert.match(inside.result, /all 2 changed files under api\//);
  const out = stageAreaGate("s1", r, plan, ["api/app.py", "worker/jobs.py"]);
  assert.equal(out.ok, false);
  assert.match(out.result, /1 of 2 changed files outside api\//);
  assert.match(out.note, /worker\/jobs\.py/);
  assert.equal(stageAreaGate("s2", r, plan, ["api/app.py"]).ok, null, "a stage that names nothing cannot be checked, and says so");
  assert.match(stageAreaGate("s3", r, plan, ["api/app.py"]).result, /says nowhere its code lives/);
  assert.equal(stageAreaGate(undefined, r, plan, ["api/app.py"]), null, "a run that builds no stage");
  assert.equal(stageAreaGate("s1", r, plan, []), null, "a run that changed nothing");
  assert.equal(stageAreaGate("zz", r, plan, ["api/app.py"]), null);
});

test("on the map a stage is a chip on the box of what it builds; what the map does not draw is counted", () => {
  const r = roadmap(stage("s1", ["api", "b3"]), stage("s2", ["api"], { status: "built" }), stage("s3", ["sqlite3"]));
  const m = planModel(plan, null, { roadmap: r });
  const api = m.nodes.find((n) => n.id === "plan:api");
  assert.deepEqual(api.planStages, ["s1 · pending", "s2 · built"]);
  assert.deepEqual(m.nodes.find((n) => n.id === "plan:dashboard").planStages, ["s1 · pending"], "b3 sits on its from end");
  assert.ok(m.nodes.find((n) => n.planStages?.includes("s3 · pending")), "a planned tool is drawn, so its stage sits on it");
  assert.deepEqual(planChipTexts(api).slice(-1), ["2 stages"]);
  assert.deepEqual(planModel(plan, null, { roadmap: roadmap(stage("s9", ["gone"])) }).planUnplaced.stages, ["s9: gone"]);
  assert.equal(planModel(plan, null, {}).nodes.some((n) => n.planStages), false, "no roadmap, no chips");
});
