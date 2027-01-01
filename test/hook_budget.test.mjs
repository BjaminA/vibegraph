// A hook's time budget (scripts/cli/hook_budget.mjs). The
// coding agent kills a hook at its own limit with nothing said; a hook now
// stops first, keeps what it finished, says NOTHING was checked, never blocks,
// and leaves the session's record alone so the next firing checks the edit.
// Stopped by an injected clock at a named stage, never by sleeping.
//
//   npm run test:hook-budget
import { actAsPerson, personEnv } from "./helpers/person.mjs";
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runHook } from "../scripts/cli/hooks.mjs";
import { hookBudgetMs, hookDeadline } from "../scripts/cli/hook_budget.mjs";
import { HOSTS } from "../scripts/cli/hosts/registry.mjs";
import { cacheDirFor } from "../scripts/envelope_cache.mjs";
import { hookLogText, readHookLog } from "../scripts/cli/hook_log.mjs";
import { hookLogEvent } from "../src/server/hooked_stream.ts";
import { decideDocTrust } from "../src/server/doc_trust.ts";
actAsPerson();

let base, root, caches = 0;
const DIRECT_NOTIFY = "\n\nfrom telemetry.alerts import notify\n\n\ndef page_direct(e):\n    notify(e)\n";
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-hook-budget-"));
  root = join(base, "fleet");
  cpSync("examples/fleet-telemetry", root, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  decideDocTrust(root, "all", true, { who: "test" });
  const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
beforeEach(() => {
  process.env.VG_CACHE_DIR = join(base, `cache${caches++}`);
  execFileSync("git", ["checkout", "-q", "--", "."], { cwd: root });
});

/** Out of time when this stage starts. */
const DEADLINE = 1e9; // also a child's real limit, so far above any parse
const outAt = (stage) => {
  let now = 0;
  return { deadline: DEADLINE, now: () => now, onStage: (s) => { if (s === stage) now = DEADLINE + 1; } };
};
const hook = (event, input, budget) => runHook(event, input, { absRoot: root, pipeline: {}, log: true, ...(budget ? { budget } : {}) });
const breakIt = (n = "") => appendFileSync(join(root, "telemetry/ingest.py"), DIRECT_NOTIFY.replace("page_direct", `page_direct${n}`));
const editOf = (session) => ({ session_id: session, tool_name: "Edit", tool_input: { file_path: join(root, "telemetry/ingest.py") } });
const bash = (session) => ({ session_id: session, tool_name: "Bash", tool_input: { command: "python fix.py" } });
const session = (id) => { try { return JSON.parse(readFileSync(join(cacheDirFor(root), "sessions", `${id}.json`), "utf-8")); } catch { return {}; } };
const SAYS = /NOTHING was checked this time/;

test("past its budget a hook says nothing was checked and does not block", () => {
  hook("prompt", { session_id: "a", prompt: "tidy telemetry/export.py" });
  breakIt();
  const r = hook("post-edit", editOf("a"), outAt("link:python"));
  assert.equal(r.block, undefined, "a break is in the tree, and it is not claimed either way");
  for (const said of [r.json.systemMessage, r.json.hookSpecificOutput.additionalContext]) {
    assert.match(said, SAYS);
    assert.match(said, /not a pass/);
    assert.match(said, /continues from where it stopped/);
  }
  assert.equal(r.json.hookSpecificOutput.hookEventName, "PostToolUse");
});

test("the same edit is checked at the next firing", () => {
  hook("prompt", { session_id: "b", prompt: "tidy telemetry/export.py" });
  const stamp = session("b").sourceStamp;
  assert.ok(stamp);
  breakIt();
  hook("post-edit", bash("b"), outAt("link:python"));
  assert.equal(session("b").sourceStamp, stamp, "the stopped run is not recorded as a check");
  // a shell command that changed nothing more: only the stamp says there is something to check
  assert.match(hook("post-edit", bash("b")).block, /\[c3\]/);
  assert.equal(session("b").ranOut, undefined);
});

test("the log has a line for the stopped run", () => {
  hook("prompt", { session_id: "c", prompt: "tidy telemetry/export.py" });
  breakIt();
  hook("post-edit", editOf("c"), outAt("discover"));
  const e = readHookLog(root).at(-1);
  assert.equal(e.event, "post-edit");
  assert.equal(e.outcome, "out of time");
  assert.equal(e.ranOut, "discover");
  assert.equal(e.checked, undefined, "it claims no rule was checked");
  assert.match(hookLogText(root, {}), /RAN OUT OF TIME \(stopped at discover\): nothing was checked/);
  assert.match(hookLogEvent(e).text, /ran out of time .* nothing was checked/, "the run's timeline says it too");
});

test("a stop hook past its budget does not claim a clean end", () => {
  hook("prompt", { session_id: "d", prompt: "tidy telemetry/export.py" });
  breakIt();
  const r = hook("stop", { session_id: "d" }, outAt("parse:python"));
  assert.equal(r.block, undefined);
  assert.match(r.json.systemMessage, SAYS);
  assert.match(r.json.systemMessage, /UNCHECKED: do not read it as a clean end/);
  assert.equal(r.json.hookSpecificOutput, undefined, "a Stop answer has no such field");
  const told = hook("prompt", { session_id: "d", prompt: "carry on" }).json.hookSpecificOutput.additionalContext;
  assert.match(told, /that turn's changes have NOT been checked yet/, "the session hears it at its next prompt");
  assert.doesNotMatch(JSON.stringify(hook("prompt", { session_id: "d", prompt: "carry on" }) ?? {}), /NOT been checked yet/, "once");
  assert.match(hook("stop", { session_id: "d" }).block, /\[c3\]/, "and the next stop still holds it");
});

test("a first check that ran out of time does not hide what the session then broke", () => {
  const start = hook("session-start", { session_id: "e", source: "startup" }, outAt("extract"));
  assert.match(start.json.hookSpecificOutput.additionalContext, SAYS);
  assert.equal(start.json.hookSpecificOutput.hookEventName, "SessionStart");
  assert.equal(session("e").baseline, undefined);
  breakIt();
  const r = hook("post-edit", editOf("e"));
  assert.match(r.json.hookSpecificOutput.additionalContext, /cannot say whether this session's edits did it[\s\S]*\[c3\]/);
});

test("a late baseline taken by a prompt is said too, once", () => {
  hook("session-start", { session_id: "g", source: "startup" }, outAt("parse:python"));
  breakIt();
  const ask = () => hook("prompt", { session_id: "g", prompt: "tidy telemetry/export.py" })?.json.hookSpecificOutput.additionalContext ?? "";
  assert.match(ask(), /baseline was taken only now[\s\S]*\[c3\]/);
  assert.doesNotMatch(ask(), /baseline was taken only now/);
});

test("time that runs out once the project is read is said the same way", () => {
  hook("prompt", { session_id: "h", prompt: "tidy telemetry/export.py" });
  breakIt();
  const r = hook("post-edit", editOf("h"), outAt("write"));
  assert.match(r.json.systemMessage, SAYS);
  assert.match(hook("post-edit", editOf("h")).block, /\[c3\]/);
});

test("no time left for the untrusted-input check: it is left out and said to be, and the rules still block", () => {
  const shellOut = () => appendFileSync(join(root, "telemetry/app.py"), "\n\n@app.route(\"/finger\")\ndef finger_route():\n    import os\n    who = request.args.get(\"who\")\n    os.system(\"finger \" + who)\n");
  const NOT_RUN = /untrusted-input check was NOT run this time[\s\S]*not a pass/;
  const FOUND = /untrusted input now reaches a dangerous sink/;
  const ask = (id) => hook("prompt", { session_id: id, prompt: "tidy telemetry/export.py" });
  ask("k");
  const had = session("k").dataflowBaseline;
  assert.ok(Array.isArray(had));

  // nothing breaks a rule: the note is the whole of what is said about this check
  shellOut();
  const r = hook("post-edit", editOf("k"), outAt("untrusted input"));
  assert.equal(r.block, undefined);
  assert.match(r.json.hookSpecificOutput.additionalContext, NOT_RUN);
  assert.doesNotMatch(r.json.hookSpecificOutput.additionalContext, FOUND);
  assert.doesNotMatch(r.json.hookSpecificOutput.additionalContext, SAYS, "the rules were checked");
  assert.deepEqual(session("k").dataflowBaseline, had, "the check left undone is not recorded as done");

  // a broken rule blocks with the same time spent, because the rules come first
  breakIt();
  const b = hook("post-edit", editOf("k"), outAt("untrusted input"));
  assert.match(b.block, /\[c3\]/);
  assert.match(b.block, NOT_RUN);

  // with time, the next firing runs it, and the flow it could not look for is still news
  const next = hook("post-edit", editOf("k")).json.hookSpecificOutput.additionalContext;
  assert.doesNotMatch(next, NOT_RUN);
  assert.match(next, FOUND);
  assert.match(next, /os\.system\("finger " \+ who\)/);
});

test("the budget is below the host's limit for every event of every host", () => {
  let n = 0;
  for (const host of HOSTS) for (const s of host.hooks.specs) {
    const ms = hookBudgetMs(s.event, host, {});
    assert.ok(ms > 0 && ms < s.timeout * 1000, `${host.id} ${s.event}: ${ms} ms of ${s.timeout} s`);
    const left = hookDeadline(s.event, host, {}) - Date.now();
    assert.ok(left < ms, "counted from the start of the process, not from now");
    n++;
  }
  assert.ok(n >= 8);
  assert.equal(hookBudgetMs("stop", HOSTS[0], { VG_HOOK_BUDGET_MS: "1234" }), 1234);
  for (const bad of ["", "0", "-5", "soon"]) assert.equal(hookBudgetMs("stop", HOSTS[0], { VG_HOOK_BUDGET_MS: bad }), 180_000 * 0.75, `"${bad}" is not a budget`);
});

test("repeated stopped hooks converge to a completed check", () => {
  hook("session-start", { session_id: "i", source: "startup" });
  process.env.VG_CACHE_DIR = join(base, `cache${caches++}`); // nothing parsed yet, as after an upgrade
  breakIt();
  // each firing has time to START two pieces of work; what is already saved starts none
  let firings = 0, r;
  const fire = () => {
    let now = 0, seen = 0;
    const budget = { deadline: DEADLINE, now: () => now, onStage: () => { if (++seen > 2) now = DEADLINE + 1; } };
    return hook("post-edit", editOf("i"), budget);
  };
  do { r = fire(); firings++; } while (r.json?.systemMessage && SAYS.test(r.json.systemMessage) && firings < 40);
  assert.ok(firings > 1 && firings < 40, `${firings} firings`);
  assert.match(r.json.hookSpecificOutput.additionalContext, /\[c3\]/, "the check was made");
});

test("the command itself: exit 0, JSON on stdout, and `check` has no budget", () => {
  const cli = (args, env, input) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args],
    { encoding: "utf-8", env: personEnv({ VG_CACHE_DIR: process.env.VG_CACHE_DIR, ...env }), input });
  const r = cli(["hook", "stop", "--root", root], { VG_HOOK_BUDGET_MS: "1" }, JSON.stringify({ session_id: "j" }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(JSON.parse(r.stdout).systemMessage, SAYS);
  assert.equal(readHookLog(root).at(-1).outcome, "out of time");
  const c = cli(["check", root], { VG_HOOK_BUDGET_MS: "1" });
  assert.doesNotMatch(c.stdout + c.stderr, /ran out of time/);
  assert.match(c.stdout, /c3/);
});
