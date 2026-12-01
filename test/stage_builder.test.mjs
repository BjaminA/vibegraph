// WHO BUILDS A ROADMAP STAGE, and the roadmap from a conversation (2026-10-27,
// PLAN-M-PLANFLOW C5: src/server/stage_builder.ts, roadmap_console.ts): a
// stage's default builder is read from the code (Claude Code where its
// folders hold another language, a planned frontend, or a project with no
// Python), a person's choice on the row wins, the chat reads the roadmap and
// prepares a stage without starting it, and accepting a stage's run in the
// Agent Manager marks it built.
//
//   npm run test:stage-builder
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageBuilder, setStageBuilder } from "../src/server/stage_builder.ts";
import { roadmapText, prepareStage } from "../src/server/roadmap_console.ts";
import { validateBuildPlan } from "../src/server/build_plan.ts";
import { saveHookedRun, loadHookedRun, snapshotTree } from "../src/server/hooked_run.ts";
import { decideHookedRun } from "../src/server/hooked_runner.ts";
import { languageForPath } from "../src/shared/languages.ts";
import { emptyPlan } from "../src/server/plan_store.ts";

const lang = (f) => languageForPath(f);
const plan = { ...emptyPlan("Forecast pump wear"), processes: [
  { id: "api", kind: "backend", label: "API", serves: "readings", at: "api/", status: "agreed" },
  { id: "web", kind: "frontend", label: "Web", serves: "operators", at: "web/", status: "agreed" },
] };
const stage = (id, extra = {}) => ({ id, capability: `build ${id}`, needs: [], groundedIn: null, status: "pending", ...extra });

test("the default builder is read from the code; a person's choice wins", () => {
  const files = ["api/app.py", "web/page.tsx"];
  assert.deepEqual(stageBuilder(stage("a", { builds: ["api"] }), files, lang, plan), { builder: "python", chosen: false, why: "its folders hold Python" });
  assert.deepEqual(stageBuilder(stage("w", { builds: ["web"] }), files, lang, plan), { builder: "claude-code", chosen: false, why: "its folders hold TypeScript" });
  assert.equal(stageBuilder(stage("w", { builds: ["web"] }), ["api/app.py"], lang, plan).why, "it builds the frontend web", "a planned frontend with no code yet");
  assert.equal(stageBuilder(stage("x"), ["index.ts"], lang, plan).why, "the project has no Python");
  assert.equal(stageBuilder(stage("x"), [], lang, plan).why, "no code yet: the builder starts it in Python");
  assert.deepEqual(stageBuilder(stage("w", { builds: ["web"], builder: "python" }), files, lang, plan), { builder: "python", chosen: true, why: "chosen on the roadmap" });
});

test("the row's switch: a builder, or back to the default; anything else refused, and the file keeps it", () => {
  const rm = { version: "1", description: "d", drafted: false, items: [stage("a"), stage("b")] };
  const set = setStageBuilder(rm, "a", "claude-code");
  assert.equal(set.plan.items[0].builder, "claude-code");
  assert.equal(set.plan.items[1].builder, undefined);
  assert.equal("builder" in setStageBuilder(set.plan, "a", null).plan.items[0], false, "null: the default again");
  assert.match(setStageBuilder(rm, "nope", "python").error, /no such stage/);
  assert.match(setStageBuilder(rm, "a", "ollama").error, /python or claude-code/);
  assert.equal(validateBuildPlan(set.plan), null);
  assert.match(validateBuildPlan({ ...rm, items: [stage("a", { builder: "ollama" })] }), /builder must be python or claude-code/);
});

test("the roadmap from a conversation: read as text; a stage prepared, never started; refusals said", () => {
  const roadmap = { version: "1", description: "d", drafted: false, ratifiedAt: "2026-10-27T00:00:00.000Z", items: [
    stage("api-stage", { builds: ["api"], status: "built" }), stage("web-stage", { builds: ["web"], needs: ["api-stage"] }), stage("later", { needs: ["web-stage"] }),
  ] };
  const i = { roadmap, pending: null, plan, files: ["api/app.py", "web/page.tsx"], languageOf: lang, flags: [{ stage: "web-stage", level: "warn", text: "a tool with no spec" }] };
  const text = roadmapText(i);
  assert.match(text, /^Roadmap \(approved 2026-10-27\): 3 stage\(s\), 1 built\./);
  assert.match(text, /2\. web-stage \[pending\] build web-stage\n   built by Claude Code \(default: its folders hold TypeScript\); builds web; needs api-stage\n   check: a tool with no spec/);
  assert.match(text, /vibegraph_build_stage: it prepares the stage, and the person presses Start/);
  const p = prepareStage(i, "web-stage");
  assert.deepEqual(p.ready, { stage: "web-stage", builder: "claude-code" });
  assert.match(p.text, /Nothing has started: the person presses Start there/);
  assert.match(prepareStage(i, "api-stage").error, /already built/);
  assert.match(prepareStage(i, "later").error, /needs web-stage built first/);
  assert.match(prepareStage(i, "ghost").error, /no stage ghost; the stages are api-stage, web-stage, later/);
  assert.match(prepareStage({ ...i, roadmap: null, pending: roadmap }, "web-stage").error, /a proposal: a person approves it/);
  assert.match(roadmapText({ ...i, roadmap: null }), /^No roadmap yet/);
});

test("the MCP tools: the roadmap read, a stage prepared through the context, a refusal an error", async () => {
  const { registerRoadmapTools } = await import("../src/mcp/roadmap_tool.ts");
  const tools = new Map();
  registerRoadmapTools({ registerTool: (name, def, fn) => tools.set(name, { def, fn }) }, {
    roadmap: () => ({ text: "Roadmap (approved): 1 stage(s), 0 built." }),
    buildStage: (s) => (s === "web-stage" ? { text: `Stage ${s} is ready` } : { error: `no stage ${s}` }),
  });
  assert.deepEqual([...tools.keys()], ["vibegraph_roadmap", "vibegraph_build_stage"]);
  assert.match(tools.get("vibegraph_build_stage").def.description, /starts NOTHING/);
  assert.equal((await tools.get("vibegraph_roadmap").fn({})).content[0].text, "Roadmap (approved): 1 stage(s), 0 built.");
  assert.equal((await tools.get("vibegraph_build_stage").fn({ stage: "web-stage" })).content[0].text, "Stage web-stage is ready");
  const refused = await tools.get("vibegraph_build_stage").fn({ stage: "ghost" });
  assert.deepEqual([refused.isError, refused.content[0].text], [true, "refused: no stage ghost"]);
});

test("accepting a stage's run in the Agent Manager is the person saying it is built; a rejection says nothing", async () => {
  const root = mkdtempSync(join(tmpdir(), "vg-stage-run-"));
  try {
    mkdirSync(join(root, ".vibegraph"), { recursive: true });
    writeFileSync(join(root, "app.py"), "x = 1\n");
    const said = [];
    const deps = { root, broadcast: () => {}, afterRestore: async () => {}, stageAccepted: (s) => { said.push(s); return `stage ${s} marked built`; } };
    const run = (id) => ({ version: 1, id, task: "build it", status: "awaiting-review", model: "m", startedAt: "2026-10-27T00:00:00.000Z", hooks: "injected", events: [], changes: [], stage: "web-stage" });
    assert.equal(snapshotTree(root, "hrun1").ok, true);
    saveHookedRun(root, run("hrun1"));
    assert.equal((await decideHookedRun(true, deps)).ok, true);
    assert.deepEqual(said, ["web-stage"]);
    assert.match(loadHookedRun(root).note, /accepted .*; stage web-stage marked built/);
    assert.equal(snapshotTree(root, "hrun2").ok, true);
    saveHookedRun(root, run("hrun2"));
    assert.equal((await decideHookedRun(false, deps)).ok, true);
    assert.deepEqual(said, ["web-stage"], "a rejected run builds nothing");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
