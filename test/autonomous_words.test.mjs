// Autonomous mode's words (2026-11-11, bench h014). A message that tells the
// agent "a person must decide" a step the mode lifts contradicts the mode: the
// first autonomous run was told by its Stop hook "do not decide them
// yourself" while the mode said decide. The fix is a mechanism, not the one
// message:
//   1. every such line goes through `whoDecidesText` (autonomy.ts), or is
//      listed below with the reason it stays a person's (the audit);
//   2. with the mode ON the words change; with it OFF they are byte for byte
//      what they were (the pinned strings);
//   3. a token step run by the agent starts no second Claude
//      (`spawnClassifier` says the in-session route), and a change to a rule
//      in force stays a person's, so a blocked session cannot loosen what
//      blocked it.
// A person's steps (turning the mode on) are written in memory.

import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inboxLine } from "../src/server/inbox.ts";
import { staysPersonsCommand, inSessionAutonomous } from "../src/server/autonomy.ts";
import { spawnClassifier } from "../scripts/cli/classify.mjs";
import { setupText } from "../scripts/cli/setup.mjs";
import { pendingReviewRefusal } from "../src/server/rule_draft.ts";
import { runAutonomous } from "../scripts/cli/autonomous.mjs";

actAsPerson(); // these tests act as a person; an agent's steps set a mark themselves

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MAIN = join(ROOT, "scripts/cli/main.mjs");
let tmp, proj;

// Claude's commands run under a stand-in session started after the mode was
// turned on (fake_session.mjs); run outside a real Claude Code session.
const SESSION = join(ROOT, "test/fixtures/autonomy/fake_session.mjs");
const claudeIn = (cwd, args) => spawnSync(process.execPath, [SESSION, process.execPath, "--experimental-strip-types", "--no-warnings", MAIN, ...args], { encoding: "utf-8", cwd });
const claude = (...args) => claudeIn(proj, args);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** A person's `autonomous on|off`, outside any session (origin null); the next session starts later. */
const personMode = (root, ...args) => { const r = runAutonomous([...args, root], null); assert.equal(r.exitCode, 0, r.text); pause(150); };
const modeOn = () => personMode(proj, "on");
const modeOff = () => personMode(proj, "off", "--keep-ratified");
const rules = (list) => writeFileSync(join(proj, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: list }, null, 2) + "\n");
const rule = (id, extra = {}) => ({ id, kind: "invariant", text: `rule ${id}`, scope: { files: ["app.py"] }, source: "agent", createdAt: "2026-11-11T00:00:00.000Z", ...extra });

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-autowords-"));
  proj = join(tmp, "proj");
  mkdirSync(join(proj, ".vibegraph"), { recursive: true });
  writeFileSync(join(proj, "app.py"), "def main():\n    return 1\n");
  writeFileSync(join(proj, ".vibegraph", "config.json"), JSON.stringify({ cacheDir: join(tmp, "cache") }, null, 2) + "\n");
});
after(() => rmSync(tmp, { recursive: true, force: true }));

// ── 1. the audit ──────────────────────────────────────────────────────────

const PERSON = /do not decide|await the person|a person's step|person's yes|only a person|a person decides|person must|for a person to|wait(s|ing)? for (a|the) person|for a person\b|until a person|the person to agree|person's steps/i;

/** Lines that say a person decides and are RIGHT to, mode or not: file → [what the line holds, why]. */
const STAYS = [
  ["scripts/cli/actor.mjs", "this is a person's step", "the guard's refusal: shown only for a step the mode does not lift, or with the mode off"],
  ["scripts/cli/autonomous.mjs", "a person", "the mode itself is a person's step"],
  ["scripts/cli/constraint_amend.mjs", "stays a person's step in autonomous mode", "the refusal of a change to a rule in force"],
  ["scripts/cli/constraints.mjs", "put back with --all / --take (a person's step)", "restore: taking back what was removed stays a person's"],
  ["scripts/cli/constraints.mjs", "it blocks like a person's rule", "a description of a ratified rule, not a decision"],
  ["scripts/cli/hook_findings.mjs", "propose a re-scope for a person to accept", "a block comes from a rule in force, whose change stays a person's"],
  ["scripts/cli/init_mod.mjs", "", "the pane: the person-in-the-loop surface"],
  ["scripts/cli/main.mjs", "--remove-mod", "taking the pane out stays a person's"],
  // 2026-12-08: with the mode on an agent's plan items land agreed (plan_ops.ts);
  // 2026-12-21: the plan's own steps too. What these files still give a person
  // is the mode-off path
  ["scripts/cli/plan.mjs", "", "the mode-off plan path stays a person's"],
  ["scripts/cli/plan_draft.mjs", "a person's step", "the mode-off words; the mode-on ones say it is the agent's"],
  ["scripts/cli/readme_render.mjs", "for a person's review and", "the synced context file describes the stated layer: rules no one ratified are not listed"],
  ["scripts/cli/rule_ledger_cli.mjs", "constraints restore", "restore stays a person's"],
  ["src/server/plan_decisions.ts", "", "the mode-off plan path stays a person's"],
  ["src/server/plan_ops.ts", "", "the mode-off plan path stays a person's"],
  ["src/server/plan_render.ts", "", "the mode-off plan path stays a person's"],
  ["src/server/setup_build.ts", "a proposed objective waits for a person", "the plan's objective stays a person's"],
  ["src/server/roadmap_check.ts", "", "the plan's roadmap check (a person's plan surface)"],
  ["src/server/arch_drift.ts", "re-state the path (a person's step)", "no command the agent can run restates the primary path"],
  ["src/server/host_observed.ts", "primary path", "no command the agent can run re-points the primary path"],
  ["src/server/dataflow_format.ts", "trusted while only a person runs it", "about who sends input, not who decides"],
  ["src/server/system_map_md.ts", "until a person states it", "the exported map describes the stated layer"],
  ["src/server/classify_server.ts", "", "the GUI's classify, pressed by a person; the CLI prints its own"],
  ["src/mcp/", "", "the MCP door only proposes, mode or not: the mode lifts the CLI's guard"],
  // promises: "the person" is the product's user, whose result a promise names, not a decider
  ["scripts/cli/promise.mjs", "(what the person must get)", "the product's user, not a decider"],
  ["scripts/cli/promise_context.mjs", "promises to the product", "the product's user, not a decider"],
  ["src/server/promise_ticket.ts", "the person must end up with", "the product's user, not a decider"],
];
/** Help text: describes the step; `autonomous`'s own usage says what the mode lifts. */
const USAGE = [
  ["scripts/cli/claim.mjs", "claim agree|reject <id> [<root>]"], ["scripts/cli/claim.mjs", "inferred for a person to agree (zero tokens)"],
  ["scripts/cli/constraints.mjs", "Survivors are stored agent-stated for a person."], ["scripts/cli/constraints.mjs", "labelled so and waits for a person"],
  ["scripts/cli/constraints.mjs", "a change for a person to accept"], ["scripts/cli/constraints.mjs", "a person decides a proposal"],
  ["scripts/cli/inbox.mjs", "every decision waiting for a person"], ["scripts/cli/inbox.mjs", "and agree / reject (a person's step)"],
  ["scripts/cli/init.mjs", "records the change for a person to accept"], ["scripts/cli/project_direction_context.mjs", "direction project agree|drop <id> [<root>]"],
  ["scripts/cli/scope.mjs", "a person's steps. Only a ratified scope"], ["scripts/cli/software.mjs", "then mark it ratified (a person's step)"],
  ["scripts/cli/system_brief.mjs", "brief codebase ratify|reject [spec|groups|scopes|path]"],
  ["scripts/cli/promise.mjs", "proposed until a person confirms"], ["scripts/cli/promise.mjs", "drop <id>      a person's steps"],
];

test("every runtime line that says a person decides goes through whoDecidesText, or says why it stays a person's", () => {
  const open = [];
  for (const d of ["scripts/cli", "src/server", "src/mcp", "src/shared"]) {
    for (const f of readdirSync(join(ROOT, d))) {
      if (!/\.(mjs|ts)$/.test(f)) continue;
      const file = `${d}/${f}`;
      const lines = readFileSync(join(ROOT, file), "utf-8").split("\n");
      lines.forEach((l, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(l) || !PERSON.test(l)) return;
        // the call may open on the line above (a long argument on its own line)
        if ([l, lines[i - 1] ?? "", lines[i - 2] ?? ""].some((x) => x.includes("whoDecidesText("))) return;
        if (STAYS.some(([p, s]) => file.startsWith(p) && l.includes(s))) return;
        if (USAGE.some(([p, s]) => file === p && l.includes(s))) return;
        open.push(`${file}:${i + 1}: ${l.trim().slice(0, 140)}`);
      });
    }
  }
  assert.deepEqual(open, [], "a message tells the agent a person decides: route it through whoDecidesText (autonomy.ts), or list it here with its reason");
});

// ── 2. the words, both ways ───────────────────────────────────────────────

const ITEMS = [{ id: "store:data/**", kind: "store", title: "t", detail: [], decidable: true }, { id: "rule:c1", kind: "rule", title: "t", detail: [], decidable: true }];

test("mode off: the words are exactly what they were", () => {
  assert.equal(inboxLine(ITEMS), "2 decisions await the person (1 store, 1 rule): `vibegraph-knowledge inbox` in a terminal outside Claude Code, the Inbox in `vibegraph-knowledge view`, or the VibeGraph pane beside the chat (/vibegraph-control). Do not decide them yourself — say they are waiting.");
  assert.equal(pendingReviewRefusal(5), "5 proposals already wait for a person (agent-stated rules and open rule changes) — ratify, accept or remove them first, so a new draft does not bury them");
  const state = { done: 0, of: 1, next: { id: "rules", title: "Rules" }, steps: [{ id: "rules", title: "Rules", status: "todo", facts: [], commands: [{ run: "vibegraph-knowledge constraints ratify <id>", who: "you", why: "w" }, { run: "vibegraph-knowledge constraints remove <id>", who: "you", why: "w" }] }] };
  const off = setupText(state, "/p");
  assert.match(off, /you:\s+vibegraph-knowledge constraints ratify/);
  assert.match(off, /"you:" is a person's step — Claude Code is refused it\./);
});

test("mode on: the agent is told the decisions are its own, and what stays a person's keeps \"you:\"", () => {
  const on = inboxLine(ITEMS, true);
  assert.doesNotMatch(on, /do not decide|await the person/i);
  assert.match(on, /Autonomous mode is on, so they are yours/);
  assert.match(on, /A change to a rule in force stays a person's/);
  assert.match(pendingReviewRefusal(5, true), /wait for you/);
  const state = { done: 0, of: 1, next: { id: "rules", title: "Rules" }, steps: [{ id: "rules", title: "Rules", status: "todo", facts: [], commands: [{ run: "vibegraph-knowledge constraints ratify <id>", who: "you", why: "w" }, { run: "vibegraph-knowledge constraints remove <id>", who: "you", why: "w" }, { run: "vibegraph-knowledge setup grant github o", who: "you", why: "w" }, { run: "vibegraph-knowledge plan agree processes <id>", who: "you", why: "w" }, { run: "vibegraph-knowledge plan promote p1", who: "you", why: "w" }, { run: "vibegraph-knowledge plan scope agree <line|all>", who: "you", why: "w" }] }] };
  const text = setupText(state, "/p", null, [], true);
  assert.match(text, /Claude \(auto\):\s+vibegraph-knowledge constraints ratify/);
  assert.match(text, /Claude \(auto\):\s+vibegraph-knowledge plan scope agree/);
  // 2026-12-08: the plan's items are the agent's in autonomous mode; 2026-12-21: promoting a rule too
  assert.match(text, /Claude \(auto\):\s+vibegraph-knowledge plan agree processes/);
  assert.match(text, /Claude \(auto\):\s+vibegraph-knowledge plan promote/);
  for (const stays of ["constraints remove", "setup grant github"]) assert.match(text, new RegExp(`you:\\s+vibegraph-knowledge ${stays}`), stays);
  assert.match(text, /starts no second Claude/);
  assert.ok(!staysPersonsCommand("vibegraph-knowledge inbox agree objective:q1"));
  assert.ok(staysPersonsCommand("vibegraph-knowledge constraints remove c1"));
  assert.ok(!staysPersonsCommand("vibegraph-knowledge inbox agree store:data/**"));
});

test("mode on, through the CLI: registries and claims say the decision is the agent's; mode off they say a person's", () => {
  modeOff();
  writeFileSync(join(proj, ".vibegraph", "stores.json"), JSON.stringify({ version: 1, entries: [{ glob: "data/**", kind: "records", status: "proposed", writers: [], readers: [], why: "w", by: "agent", at: "2026-11-11T00:00:00.000Z" }] }, null, 2) + "\n");
  const off = claude("stores", "--root", proj);
  modeOn();
  const on = claude("stores", "--root", proj);
  modeOff();
  assert.match(off.stdout, /wait for a person:/, off.stdout + off.stderr);
  assert.match(on.stdout, /wait for you \(autonomous mode/, on.stdout + on.stderr);
});

// ── 3. the mechanisms ─────────────────────────────────────────────────────

test("a token step run by the agent in autonomous mode starts no second Claude; off, or a person, nothing changes", () => {
  modeOn();
  const r = spawnClassifier({ prompt: "x", cwd: proj, env: { ...process.env, CLAUDECODE: "1", VG_CLAUDE_BIN: "/nonexistent/claude" } });
  assert.equal(r.ok, false);
  assert.equal(r.inSession, true);
  assert.match(r.error, /--dry-run/);
  assert.match(r.error, /--reply <that file>/);
  assert.equal(inSessionAutonomous(proj, { CLAUDECODE: "" }), false, "a person at a terminal with the mode on: the spawn stays");
  modeOff();
  assert.equal(inSessionAutonomous(proj, { CLAUDECODE: "1" }), false, "mode off: the spawn stays");
  const off = spawnClassifier({ prompt: "x", cwd: proj, env: { ...process.env, CLAUDECODE: "1", VG_CLAUDE_BIN: "/nonexistent/claude" } });
  assert.notEqual(off.inSession, true);
});

test("mode on: the agent cannot accept a change to a rule in force, but may on its own unratified rule", () => {
  const proposal = { id: "p1", at: "2026-11-11T00:00:00.000Z", by: "agent", why: "narrower", patch: { text: "narrower" } };
  rules([rule("c1", { source: "human", proposals: [proposal] }), rule("c2", { ratified: { by: "agent", via: "autonomous", at: "2026-11-11T00:00:00.000Z" }, proposals: [proposal] }), rule("c3", { proposals: [proposal] })]);
  modeOn();
  for (const inForce of ["c1", "c2"]) {
    const r = claude("constraint", "accept", inForce, "p1", "--root", proj);
    assert.equal(r.status, 1, `${inForce}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr + r.stdout, /in force/);
  }
  const ok = claude("constraint", "accept", "c3", "p1", "--root", proj);
  assert.equal(ok.status, 0, ok.stderr);
  const after = JSON.parse(readFileSync(join(proj, ".vibegraph", "constraints.json"), "utf-8")).constraints;
  assert.equal(after.find((c) => c.id === "c1").text, "rule c1");
  assert.equal(after.find((c) => c.id === "c2").text, "rule c2");
  assert.equal(after.find((c) => c.id === "c3").text, "narrower");
  modeOff();
  const refused = claude("constraint", "accept", "c1", "p1", "--root", proj);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /refused: `constraints accept`/, "mode off: the guard refuses, as before");
});

test("a rule the agent ratified reads as in force, not waiting (setup's rules step, `constraints list`)", async () => {
  const { setupState } = await import("../src/server/setup_state.ts");
  const rulesStep = () => setupState(proj).steps.find((s) => s.id === "rules");
  rules([rule("c1")]);
  assert.equal(rulesStep().status, "waiting", "an agent-stated rule nobody ratified waits, as before");
  rules([rule("c1", { ratified: { by: "agent", via: "autonomous", at: "2026-11-11T00:00:00.000Z" } })]);
  assert.equal(rulesStep().status, "done");
  modeOn();
  const listed = claude("constraints", "list", "--root", proj);
  modeOff();
  assert.match(listed.stdout, /c1 {2}\[agent · ratified by the agent \(autonomous mode\), NOT human-reviewed\]/);
});

// ── 4. the same shape elsewhere: a way for the agent to weaken what constrains it ──

test("mode on: a waiver stays a person's (its only writer is `constraints waive`)", () => {
  rules([rule("c1", { source: "human" }), rule("c2", { ratified: { by: "agent", via: "autonomous", at: "2026-11-11T00:00:00.000Z" } })]);
  modeOn();
  const before = readFileSync(join(proj, ".vibegraph", "constraints.json"), "utf-8");
  for (const id of ["c1", "c2"]) {
    const r = claude("constraints", "waive", id, "--at", "app.py:2", "--why", "a legitimate exception", "--root", proj);
    assert.equal(r.status, 1, `${id}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /refused: `constraints waive`/);
  }
  assert.equal(readFileSync(join(proj, ".vibegraph", "constraints.json"), "utf-8"), before);
  modeOff();
});

test("mode on: an agent-ratified spec has its quotes checked, and a model's edit sends a ratified spec back to draft", async () => {
  const { cpSync } = await import("node:fs");
  const { runSoftware } = await import("../scripts/cli/software.mjs");
  const { loadSpec, specFile } = await import("../src/server/software_store.ts");
  const root = join(tmp, "spec");
  cpSync(join(ROOT, "test/fixtures/software/sw_demo"), root, { recursive: true });
  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph", "config.json"), JSON.stringify({ cacheDir: join(tmp, "cache") }, null, 2) + "\n");
  personMode(root, "on");
  const drafted = await runSoftware(["add", "ledgerbox", "--from", join(root, "docs/ledgerbox.md"), "--reply", join(root, "docs/reply.json"), "--root", root]);
  assert.equal(drafted.exitCode, 0, drafted.text);
  const agent = (...args) => claudeIn(root, [...args, "--root", root]);
  // a quote that is not in the saved source: the agent's ratify is refused, as a person's would be
  const file = join(root, specFile("ledgerbox"));
  const good = readFileSync(file, "utf-8");
  const bad = JSON.parse(good);
  bad.rules[0].cite = "words the documentation never says";
  writeFileSync(file, JSON.stringify(bad, null, 2) + "\n");
  const refused = agent("software", "ratify", "ledgerbox");
  assert.notEqual(refused.status, 0, refused.stdout);
  assert.match(refused.stdout + refused.stderr, /not in the saved sources/);
  assert.equal(loadSpec(root, "ledgerbox").status, "draft");
  // the real quotes: ratified by the agent, stamped so
  writeFileSync(file, good);
  const ok = agent("software", "ratify", "ledgerbox");
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(loadSpec(root, "ledgerbox").status, "ratified");
  assert.equal(loadSpec(root, "ledgerbox").ratifiedBy?.who, "agent");
  // a model's edit to the ratified spec sends it back to draft, mode or not
  const e = agent("software", "rule", "update", "ledgerbox", "--id", "s1", "--why", "a model's rewording");
  assert.equal(e.status, 0, e.stderr);
  assert.equal(loadSpec(root, "ledgerbox").status, "draft");
  assert.match(loadSpec(root, "ledgerbox").changes.at(-1).change, /back to DRAFT: a model edited it/);
});
