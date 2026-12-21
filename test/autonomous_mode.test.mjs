// Autonomous mode (2026-11-11, bench h014). With the mode OFF nothing changes:
// Claude's ratify is refused and no file moves. With it ON, Claude's decision
// runs, is stamped as the agent's (never a person's), is logged, and an
// agent-ratified rule may block. Some steps stay a person's whatever the mode.
//
// Claude's commands run through the CLI with Claude Code's mark, under a stand-in
// session (test/fixtures/autonomy/fake_session.mjs) started after the mode was
// turned on, as a real session is. A person's steps (turning the mode on and
// off) are computed in memory through the same functions the command calls,
// outside any session, as the other decision tests here do.
//
// Run outside a Claude Code session: inside one, the real session is the
// origin, it started before the mode, and the mode rightly lifts nothing.

import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConstraints, rulesMayBlock, awaitsReview } from "../src/server/constraint_store.ts";
import { autonomousMode } from "../src/server/autonomy.ts";
import { findingsOf } from "../scripts/cli/hook_findings.mjs";
import { runAutonomous } from "../scripts/cli/autonomous.mjs";
import { setupText } from "../scripts/cli/setup.mjs";

actAsPerson(); // these tests act as a person; an agent's steps set a mark themselves

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MAIN = join(ROOT, "scripts/cli/main.mjs");
let tmp, proj;

const SESSION = join(ROOT, "test/fixtures/autonomy/fake_session.mjs");
/** A command Claude Code runs: its mark is set, by a session started now. */
const claude = (...args) => spawnSync(process.execPath, [SESSION, process.execPath, "--experimental-strip-types", "--no-warnings", MAIN, ...args], { encoding: "utf-8", cwd: proj });
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** A person's `autonomous …`, in memory, outside any session (origin null);
 *  the session that follows starts later, as a real one does. */
const person = (...args) => { const r = runAutonomous([...args, proj], null); pause(150); return r; };

const rulesFile = () => join(proj, ".vibegraph", "constraints.json");
const rule = (id, text) => ({ id, kind: "invariant", text, scope: { files: ["app.py"] }, source: "agent", createdAt: "2026-11-11T00:00:00.000Z" });

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-autonomous-"));
  proj = join(tmp, "proj");
  mkdirSync(join(proj, ".vibegraph"), { recursive: true });
  writeFileSync(join(proj, "app.py"), "def main():\n    return 1\n");
  writeFileSync(join(proj, "README.md"), "# demo\n\nEvery write goes through main.\n");
  writeFileSync(join(proj, ".vibegraph", "config.json"), JSON.stringify({ cacheDir: join(tmp, "cache") }, null, 2) + "\n");
  writeFileSync(rulesFile(), JSON.stringify({ version: "1", constraints: [rule("c1", "Every write goes through main."), rule("c2", "A guess.")] }, null, 2) + "\n");
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("mode off: Claude's ratify is refused and no file moves", () => {
  const before = readFileSync(rulesFile(), "utf-8");
  const r = claude("constraints", "ratify", "c1", "--root", proj);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /refused: `constraints ratify`/);
  assert.equal(readFileSync(rulesFile(), "utf-8"), before);
  assert.equal(existsSync(join(proj, ".vibegraph", "autonomous-log.jsonl")), false);
  assert.equal(claude("sources", "trust", "README.md").status, 1);
  assert.equal(existsSync(join(proj, ".vibegraph", "document-trust.json")), false);
});

test("the mode is a person's to turn on: Claude is refused", () => {
  const r = claude("autonomous", "on");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /refused: `autonomous on`/);
  assert.equal(autonomousMode(proj), false);
});

test("turned on: its own file, config.json untouched", () => {
  const before = readFileSync(join(proj, ".vibegraph", "config.json"), "utf-8");
  assert.equal(person("on").exitCode, 0);
  assert.equal(JSON.parse(readFileSync(join(proj, ".vibegraph", "autonomous.json"), "utf-8")).on, true);
  assert.equal(readFileSync(join(proj, ".vibegraph", "config.json"), "utf-8"), before);
  assert.match(claude("autonomous", "status").stdout, /ON/);
});

test("mode on: Claude ratifies; the rule stays agent-stated, stamped, logged, and may block", () => {
  const r = claude("constraints", "ratify", "c1");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ratified by the agent in autonomous mode/);
  const c1 = loadConstraints(proj).find((c) => c.id === "c1");
  assert.equal(c1.source, "agent", "never made a person's");
  assert.deepEqual({ by: c1.ratified.by, via: c1.ratified.via }, { by: "agent", via: "autonomous" });
  assert.equal(c1.changes.at(-1).by, "agent");
  assert.equal(rulesMayBlock(c1), true);
  assert.equal(awaitsReview(c1), false);
  const c2 = loadConstraints(proj).find((c) => c.id === "c2");
  assert.equal(rulesMayBlock(c2), false, "an unratified agent rule is still advice");
  const log = readFileSync(join(proj, ".vibegraph", "autonomous-log.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(log.length, 1);
  assert.equal(log[0].step, "constraints ratify");
  const rep = person("report").text;
  assert.match(rep, /constraints ratify/);
  assert.match(rep, /c1 .*Every write goes through main/);
});

test("an agent-ratified rule's violation gates in the hooks; an unratified one is advice", () => {
  const row = (ratified) => ({ id: "c1", rule: "callers-only", verdict: "violated", offenders: ["app.py:module/x.fn"], reason: "r", described: "d", source: "agent", ...(ratified ? { ratified: { by: "agent", via: "autonomous", at: "2026-11-11T00:00:00.000Z" } } : {}) });
  assert.equal(findingsOf({ results: [row(true)] })[0].gates, true);
  assert.equal(findingsOf({ results: [row(false)] })[0].gates, false);
  assert.doesNotMatch(findingsOf({ results: [row(true)] })[0].reason, /not yet ratified/);
});

test("mode on: other decisions are stamped as the agent's (a document, the inbox)", () => {
  const t = claude("sources", "trust", "README.md");
  assert.equal(t.status, 0, t.stdout + t.stderr);
  const trust = JSON.parse(readFileSync(join(proj, ".vibegraph", "document-trust.json"), "utf-8"));
  assert.deepEqual({ who: trust.documents["README.md"].who, via: trust.documents["README.md"].via }, { who: "agent", via: "autonomous" });
  const i = claude("inbox", "agree", "rule:c2", "--quick");
  assert.equal(i.status, 0, i.stdout + i.stderr);
  assert.match(i.stdout, /ratified by the agent \(autonomous mode\)/);
  const c2 = loadConstraints(proj).find((c) => c.id === "c2");
  assert.equal(c2.source, "agent");
  assert.equal(c2.ratified.via, "autonomous");
});

// 2026-12-08: the plan's items became the agent's in autonomous mode
// (test:autonomous-plan); 2026-12-21: the plan's own steps too, promoting a
// planned rule included: it lands agent-stated and agent-ratified, logged
test("mode on: Claude starts the plan, closes it, and promotes a planned rule, agent-ratified and logged", () => {
  const init = claude("plan", "init", "Every write goes through main");
  assert.equal(init.status, 0, init.stdout + init.stderr);
  assert.match(init.stdout, /plan started by the agent: autonomous mode/);
  const add = claude("plan", "edit", JSON.stringify({ op: "add", section: "policies", item: { id: "p1", text: "Only main writes", why: "one writer" } }));
  assert.equal(add.status, 0, add.stdout + add.stderr);
  const pr = claude("plan", "promote", "p1");
  assert.equal(pr.status, 0, pr.stdout + pr.stderr);
  assert.match(pr.stdout, /agent-stated and ratified by the agent in autonomous mode/);
  const c = loadConstraints(proj).find((x) => /Only main writes/.test(x.text));
  assert.equal(c.source, "agent", "never made a person's");
  assert.deepEqual({ by: c.ratified.by, via: c.ratified.via }, { by: "agent", via: "autonomous" });
  assert.equal(rulesMayBlock(c), true);
  const close = claude("plan", "close");
  assert.equal(close.status, 0, close.stdout + close.stderr);
  const steps = readFileSync(join(proj, ".vibegraph", "autonomous-log.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l).step);
  for (const s of ["plan init", "plan promote", "plan close"]) assert.ok(steps.includes(s), `${s} is logged`);
  assert.equal(claude("plan", "reopen").status, 0);
});

test("mode on: taking down or loosening what is in force, and the mode itself, stay a person's", () => {
  for (const args of [["constraints", "remove", "c1"], ["constraints", "waive", "c1"], ["autonomous", "off"], ["trace", "enable"], ["init", "--remove-hooks"], ["setup", "grant", "github", "o"]]) {
    const r = claude(...args);
    assert.equal(r.status, 1, `${args.join(" ")} should be refused`);
    assert.match(r.stderr, /refused:/);
  }
  assert.ok(loadConstraints(proj).some((c) => c.id === "c1"));
  assert.equal(autonomousMode(proj), true);
});

test("setup says whose step is whose: a person's with the mode off, the agent's with it on", () => {
  const state = { done: 0, of: 1, next: { id: "rules", title: "Rules" }, steps: [{ id: "rules", title: "Rules", status: "waiting", facts: [], commands: [{ who: "you", run: "vibegraph-knowledge constraints ratify c1", why: "decide it" }] }] };
  const off = setupText(state, proj), on = setupText(state, proj, null, [], true);
  assert.match(off, /you:\s+vibegraph-knowledge constraints ratify c1/);
  assert.doesNotMatch(off, /AUTONOMOUS/);
  assert.match(on, /Claude \(auto\):\s+vibegraph-knowledge constraints ratify c1/);
  assert.match(on, /AUTONOMOUS MODE is on/);
});

test("turned off, the agent's ratifications are handed back and Claude is refused again", () => {
  const r = person("off");
  assert.equal(r.exitCode, 0);
  assert.match(r.text, /c1, c2/);
  for (const c of loadConstraints(proj)) {
    assert.equal(c.ratified, undefined);
    assert.equal(rulesMayBlock(c), false);
    assert.equal(awaitsReview(c), true);
  }
  assert.equal(existsSync(join(proj, ".vibegraph", "autonomous.json")), false);
  assert.equal(claude("constraints", "ratify", "c1").status, 1);
});
