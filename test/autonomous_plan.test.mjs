// The plan with no person in the loop, in autonomous mode (2026-12-08, Ben:
// "when autonomous mode, I don't want to have to review or approve anything;
// I can just reject and change"; then: the mode stays off by default, a person
// turns it on). With the mode on, an agent's plan edits land AGREED, marked as
// the agent's; nothing waits for a person, who may still reject or edit any of
// it. With the mode off, an agent proposes exactly as before.
//
// Every root here names its own cache (config.json cacheDir), so the grant
// `autonomous on` writes never touches the real cache.

import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyPlanOps } from "../src/server/plan_ops.ts";
import { emptyPlan, loadPlan, savePlan } from "../src/server/plan_store.ts";
import { planBacklog, formatBacklog, reviewOps, backlogCount } from "../src/server/plan_review.ts";
import { autonomyState, autonomousMode, setAutonomousMode, staysPersons, staysPersonsCommand, MODE_FILE } from "../src/server/autonomy.ts";
import { planToolEdit } from "../src/server/plan_server.ts";
import { runAutonomous, stepRoot } from "../scripts/cli/autonomous.mjs";
import { sessionOrigin } from "../scripts/cli/session_origin.mjs";
import { personEnv as withoutMarks } from "./helpers/person.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MAIN = join(ROOT, "scripts/cli/main.mjs");
/** `autonomous on` reads the process tree and refuses under any Claude Code session, by design: no environment
 *  clears it. Two tests need a person's terminal for it, as in autonomous_session.test.mjs. */
const IN_A_SESSION = sessionOrigin() ? "run outside a Claude Code session: `autonomous on` refuses inside one" : false;
const tmp = mkdtempSync(join(tmpdir(), "vg-autoplan-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

let n = 0;
/** A project root with its own cache, and a plan when asked. */
function project(withPlan = true) {
  const root = join(tmp, `p${++n}`);
  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph", "config.json"), JSON.stringify({ cacheDir: join(tmp, `cache${n}`) }, null, 2) + "\n");
  if (withPlan) savePlan(root, emptyPlan("Readings reach the dashboard within a minute"));
  return root;
}

/** The environment a person's terminal has: no agent's marks, no override. */
const personEnv = () => { const e = withoutMarks({ VG_PERSON_NO_TTY: "1" }); delete e.NODE_TEST_CONTEXT; return e; };
const cli = (root, args, env = personEnv()) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", MAIN, ...args, "--root", root], { encoding: "utf-8", cwd: root, env });

const api = { id: "api", kind: "backend", label: "API", serves: "readings within a minute" };
const auto = { autonomous: true };
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

test("off by default: no mode file is off, and only a person turning it on makes an agent's edit land agreed", () => {
  const root = project();
  assert.deepEqual(autonomyState(root), { on: false });
  assert.match(runAutonomous(["status", root], null).text, /autonomous mode is off/);
  const proposed = planToolEdit(root, [{ op: "add", section: "processes", item: api }]);
  assert.match(proposed.text, /PROPOSED/);
  assert.equal(loadPlan(root).processes[0].status, "proposed");
  setAutonomousMode(root, true, "a person");
  assert.equal(autonomousMode(root), true);
  const agreed = planToolEdit(root, [{ op: "add", section: "stack", item: { tool: "flask", role: "web-framework" } }]);
  assert.match(agreed.text, /AGREED \(autonomous mode/);
  setAutonomousMode(root, false, "a person");
  assert.equal(existsSync(join(root, MODE_FILE)), false);
  assert.equal(autonomousMode(root), false);
});

test("mode on: an agent's add, change and agree land agreed, marked as the agent's", () => {
  const base = applyPlanOps(emptyPlan("o"), [{ op: "add", section: "processes", item: { ...api, status: "agreed" } }], "human").plan;
  const added = applyPlanOps(base, [{ op: "add", section: "stack", item: { tool: "flask", role: "web-framework", agreedBy: "agent" } }], "agent", undefined, auto);
  assert.equal(added.error, undefined);
  const flask = added.plan.stack[0];
  assert.deepEqual({ status: flask.status, agreedBy: flask.agreedBy }, { status: "agreed", agreedBy: "agent" });
  assert.match(added.changes[0], /agreed by the agent: autonomous mode/);

  const changed = applyPlanOps(added.plan, [{ op: "update", section: "processes", id: "api", fields: { label: "Ingest API" } }], "agent", undefined, auto).plan;
  const p = changed.processes[0];
  assert.deepEqual({ status: p.status, agreedBy: p.agreedBy, was: p.agreedAs.label }, { status: "agreed", agreedBy: "agent", was: "API" });
  assert.equal(p.agreedAs.agreedBy, undefined, "the kept version is the person's, unmarked");

  // without the mode: exactly as before
  const off = applyPlanOps(base, [{ op: "update", section: "processes", id: "api", fields: { label: "X" } }, { op: "add", section: "stack", item: { tool: "redis-py", role: "cache" } }], "agent");
  assert.equal(off.plan.processes[0].status, "proposed");
  assert.equal(off.plan.stack[0].status, "proposed");
  assert.equal(applyPlanOps(off.plan, [{ op: "agree", section: "stack", id: "redis-py" }], "agent").error?.includes("only a person agrees"), true);

  const agreed = applyPlanOps(off.plan, [{ op: "agree", section: "stack", id: "redis-py" }], "agent", undefined, auto).plan;
  assert.deepEqual({ status: agreed.stack[0].status, agreedBy: agreed.stack[0].agreedBy }, { status: "agreed", agreedBy: "agent" });
  // a person's own work is never marked as the agent's
  const human = applyPlanOps(base, [{ op: "add", section: "stack", item: { tool: "flask", role: "web-framework", status: "agreed", agreedBy: "agent" } }], "human", undefined, auto).plan;
  assert.equal(human.stack[0].agreedBy, undefined);
});

test("a person may reject what the agent agreed (back to their version, or dropped) or edit it to make it theirs", () => {
  const base = applyPlanOps(emptyPlan("o"), [{ op: "add", section: "processes", item: { ...api, status: "agreed" } }], "human").plan;
  const byAgent = applyPlanOps(base, [
    { op: "update", section: "processes", id: "api", fields: { label: "Ingest API" } },
    { op: "add", section: "stack", item: { tool: "flask", role: "web-framework" } },
  ], "agent", undefined, auto).plan;
  const rejected = applyPlanOps(byAgent, [{ op: "reject", section: "processes", id: "api" }, { op: "reject", section: "stack", id: "flask" }], "human");
  assert.equal(rejected.error, undefined);
  assert.deepEqual(rejected.plan.processes[0], { ...api, status: "agreed" }, "the version the person agreed comes back, unmarked");
  assert.equal(rejected.plan.stack[0].status, "dropped");
  assert.equal(rejected.plan.stack[0].agreedBy, undefined);

  const edited = applyPlanOps(byAgent, [{ op: "update", section: "processes", id: "api", fields: { serves: "readings in 30 s" } }], "human").plan.processes[0];
  assert.equal(edited.agreedBy, undefined);
  assert.equal(edited.agreedAs, undefined);
  // a person's own agreed item is not a proposal to reject
  assert.match(applyPlanOps(base, [{ op: "reject", section: "processes", id: "api" }], "human").error, /not a proposal/);
});

// 2026-12-21 (Ben: "the llm to have full control on planning … then once in
// there, work with it until we have a review"): the plan's own steps are the
// agent's with the mode on; with it off they stay a person's
test("mode on: the agent starts the plan, sets its objective, closes and reopens it, settles questions; a decision lands agreed", () => {
  const started = applyPlanOps(null, [{ op: "set-objective", text: "Readings reach the dashboard" }], "agent", undefined, auto);
  assert.equal(started.error, undefined);
  assert.equal(started.plan.objective, "Readings reach the dashboard");
  assert.equal(started.plan.changelog[0].by, "agent");
  assert.match(started.plan.changelog[0].change, /plan started by the agent: autonomous mode/);
  assert.match(applyPlanOps(null, [{ op: "set-objective", text: "x" }], "agent").error, /a person starts a plan/, "mode off: still a person's");

  const base = applyPlanOps(emptyPlan("o"), [{ op: "add", section: "open", item: { text: "Which queue?" } }], "human").plan;
  const obj = applyPlanOps(base, [{ op: "set-objective", text: "something else" }], "agent", undefined, auto).plan;
  assert.equal(obj.objective, "something else");
  assert.ok(!obj.open.some((q) => q.text.startsWith("Proposed objective:")));
  assert.match(obj.changelog.at(-1).change, /set by the agent: autonomous mode/);
  const proposedOff = applyPlanOps(base, [{ op: "set-objective", text: "something else" }], "agent").plan;
  assert.equal(proposedOff.objective, "o", "mode off: an agent's objective is a question");

  const closed = applyPlanOps(base, [{ op: "close" }], "agent", undefined, auto).plan;
  assert.equal(closed.closed, true);
  assert.equal(applyPlanOps(closed, [{ op: "reopen" }], "agent", undefined, auto).plan.closed, false);
  assert.match(applyPlanOps(base, [{ op: "close" }], "agent").error, /only a person closes/, "mode off");

  const q = base.open[0].id;
  const answered = applyPlanOps(base, [{ op: "close-question", id: q, note: "redis" }], "agent", undefined, auto).plan;
  assert.equal(answered.open.length, 0);
  assert.equal(answered.resolved[0].by, "agent");
  assert.equal(applyPlanOps(answered, [{ op: "reopen-question", id: q }], "agent", undefined, auto).plan.open.length, 1);
  assert.match(applyPlanOps(base, [{ op: "close-question", id: q }], "agent").error, /only a person closes or drops a question/, "mode off");
  const decided = applyPlanOps(base, [{ op: "decide", said: "use a queue", effects: [{ op: "add", section: "stack", item: { tool: "redis-py", role: "cache" } }], evidence: [] }], "agent", undefined, auto).plan;
  assert.equal(decided.decisions[0].status, "agreed");
  assert.equal(decided.decisions[0].by, "agent");
  assert.ok(decided.stack.some((t) => t.tool === "redis-py"), "its effects applied");
});

test("plan review: what the agent agreed is listed, never counted as waiting, and may be rejected by name", () => {
  const base = applyPlanOps(emptyPlan("o"), [{ op: "add", section: "processes", item: { ...api, status: "agreed" } }], "human").plan;
  const plan = applyPlanOps(base, [{ op: "update", section: "processes", id: "api", fields: { label: "Ingest API" } }, { op: "add", section: "stack", item: { tool: "flask", role: "web-framework" } }], "agent", undefined, auto).plan;
  const b = planBacklog(plan);
  assert.equal(backlogCount(b), 0);
  assert.deepEqual(b.agentAgreed.map((p) => `${p.section}:${p.id}:${p.kind}`), ["processes:api:change", "stack:flask:new"]);
  const text = formatBacklog(b);
  assert.match(text, /^Nothing awaits review/);
  assert.match(text, /Agreed by the agent \(autonomous mode\): 2/);
  assert.match(text, /processes:api — changed label/);
  const ops = reviewOps(b, [], ["stack:flask"]);
  assert.deepEqual(ops, { ops: [{ op: "reject", section: "stack", id: "flask" }] });
  assert.deepEqual(reviewOps(b, ["all"], []).ops, [], "`all` still means what waits");
});

test("the CLI, MCP and the person-step list: with the mode turned on an agent's edit lands agreed; turned off, proposed", { skip: IN_A_SESSION }, () => {
  const root = project();
  const on = cli(root, ["autonomous", "on"]);
  assert.equal(on.status, 0, on.stderr);
  const add = cli(root, ["plan", "edit", JSON.stringify({ op: "add", section: "processes", item: api }), "--as", "agent"]);
  assert.equal(add.status, 0, add.stderr);
  assert.match(add.stdout, /agreed by the agent: autonomous mode/);
  assert.equal(loadPlan(root).processes[0].agreedBy, "agent");
  const review = cli(root, ["plan", "review"]);
  assert.equal(review.status, 0, review.stderr);
  assert.match(review.stdout, /Agreed by the agent \(autonomous mode\): 1/);
  const reject = cli(root, ["plan", "review", "--reject", "processes:api"]);
  assert.equal(reject.status, 0, reject.stderr);
  assert.equal(loadPlan(root).processes[0].status, "dropped");

  const mcp = planToolEdit(root, [{ op: "add", section: "stack", item: { tool: "flask", role: "web-framework" } }]);
  assert.match(mcp.text, /AGREED \(autonomous mode/);
  assert.equal(loadPlan(root).stack[0].status, "agreed");

  assert.equal(cli(root, ["autonomous", "off"]).status, 0);
  const off = cli(root, ["plan", "edit", JSON.stringify({ op: "add", section: "stack", item: { tool: "redis-py", role: "cache" } }), "--as", "agent"]);
  assert.equal(off.status, 0, off.stderr);
  assert.match(off.stdout, /\(as a proposal\)/);
  assert.equal(loadPlan(root).stack.find((t) => t.tool === "redis-py").status, "proposed");

  for (const step of ["plan agree", "plan review --agree/--reject", "plan init", "plan close", "plan reopen", "plan promote", "plan drop open"]) assert.equal(staysPersons(step), false, `${step} is the agent's in autonomous mode`);
  for (const step of ["constraints remove", "constraints waive", "constraints restore", "setup grant", "trace enable", "hook install --remove", "init --remove-hooks", "autonomous on", "autonomous off"]) assert.equal(staysPersons(step), true, `${step} stays a person's`);
  assert.equal(staysPersonsCommand("vibegraph inbox agree plan:stack:flask"), false);
  assert.equal(staysPersonsCommand("vibegraph inbox agree objective:q1"), false);
  assert.equal(staysPersonsCommand("vibegraph constraints remove c1"), true);
});

// 2026-12-08, found by the sweep: the lift read the mode (and wrote its log) in
// the folder the command ran from, not the project it acts on, so a project a
// person turned ON lifted steps aimed at a project left off (and the other way
// round, a step on a project turned on was refused from any other folder).
test("the lift reads the mode of the project the step acts on, not the folder it runs from", { skip: IN_A_SESSION }, () => {
  const onRoot = project(false);
  assert.equal(cli(onRoot, ["autonomous", "on"]).status, 0);
  const offRoot = project(false);
  assert.equal(stepRoot(["ratify", "c1", offRoot], onRoot), offRoot);
  assert.equal(stepRoot(["ratify", "c1"], onRoot), onRoot, "no directory named: the folder it runs in");
  assert.equal(stepRoot(["ratify", "c1", "--root"], onRoot), onRoot);
  pause(200); // the mode must predate the session (liftCheck)

  // a command Claude Code runs, from a session started now (the mode suite's helper)
  const SESSION = join(ROOT, "test/fixtures/autonomy/fake_session.mjs");
  const run = (cwd, args) => spawnSync(process.execPath, [SESSION, process.execPath, "--experimental-strip-types", "--no-warnings", MAIN, ...args], { encoding: "utf-8", cwd, env: personEnv() });
  const refused = run(onRoot, ["constraints", "ratify", "c1", offRoot]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /refused: `constraints ratify/, "the project named is off");
  assert.equal(existsSync(join(onRoot, ".vibegraph", "autonomous-log.jsonl")), false, "nothing logged in the wrong folder");

  const lifted = run(offRoot, ["constraints", "ratify", "c1", onRoot]);
  assert.doesNotMatch(lifted.stderr, /refused: `constraints ratify/, "the project named is on: lifted");
});
