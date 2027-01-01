// Autonomous mode is set only outside a session (2026-11-13, PR #24's
// question: can the agent turn the mode on by itself?). Before this, yes: the
// flag was a key in .vibegraph/config.json, which the agent can write, and the
// CLI's own guard read the command's environment, which the command can edit.
// Now:
//   - the mode is .vibegraph/autonomous.json AND a grant outside the project
//     naming that file's inode and change time; a file `autonomous on` did not
//     write (or that changed after it) is off;
//   - the mode lifts a step only for a session that started AFTER it was
//     turned on, the session read from the process tree (session_origin.mjs);
//   - `autonomous on|off` is refused when a session is above the command,
//     whatever the command's environment says.
// A command that drops the session variable from its own environment is
// pinned through a process table in memory (the mod's guard refuses writing
// that command, and is not worked around). The stand-in session
// (fixtures/autonomy/fake_session.mjs) is the real /proc walk. Run outside a
// Claude Code session.

import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { autonomyState, autonomousMode, MODE_FILE } from "../src/server/autonomy.ts";
import { liftCheck, runAutonomous } from "../scripts/cli/autonomous.mjs";
import { sessionOrigin } from "../scripts/cli/session_origin.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MAIN = join(ROOT, "scripts/cli/main.mjs");
const SESSION = join(ROOT, "test/fixtures/autonomy/fake_session.mjs");
const NODE = [process.execPath, "--experimental-strip-types", "--no-warnings"];
const IN_A_SESSION = process.env.CLAUDECODE ? "run outside a Claude Code session: inside one, the real session is the origin" : false;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
let tmp, proj;

const rulesFile = () => join(proj, ".vibegraph", "constraints.json");
const freshRule = () => writeFileSync(rulesFile(), JSON.stringify({ version: "1", constraints: [{ id: "c1", kind: "invariant", text: "Every write goes through main.", scope: { files: ["app.py"] }, source: "agent", createdAt: "2026-11-13T00:00:00.000Z" }] }, null, 2) + "\n");
const ratified = () => !!JSON.parse(readFileSync(rulesFile(), "utf-8")).constraints[0].ratified;
const ratifyUnderSession = () => spawnSync(process.execPath, [SESSION, ...NODE, MAIN, "constraints", "ratify", "c1", "--root", proj], { encoding: "utf-8", cwd: proj });
const off = () => runAutonomous(["off", proj], null);

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-autosession-"));
  proj = join(tmp, "proj");
  mkdirSync(join(proj, ".vibegraph"), { recursive: true });
  writeFileSync(join(proj, "app.py"), "def main():\n    return 1\n");
  writeFileSync(join(proj, ".vibegraph", "config.json"), JSON.stringify({ cacheDir: join(tmp, "cache") }, null, 2) + "\n");
});
after(() => rmSync(tmp, { recursive: true, force: true }));

// ── the process table ────────────────────────────────────────────────────

/** A process table in memory: pid → { ppid, start (ticks), carries }. */
const table = (rows) => ({
  bootMs: () => 1_000_000,
  ticksPerSecond: () => 100,
  stat(pid) { const r = rows[pid]; if (!r) throw new Error("no such process"); return { ppid: r.ppid, startTicks: r.start }; },
  carriesSession: (pid) => !!rows[pid]?.carries,
});

test("the session is the first process above the ones that carry its variable, even when the command dropped it", () => {
  const rows = {
    1: { ppid: 0, start: 0 },
    200: { ppid: 1, start: 500 },                  // Claude Code: does not carry it, starts its shells with it
    300: { ppid: 200, start: 900, carries: true }, // the tool call's shell
    400: { ppid: 300, start: 950 },                // the command, its own environment stripped of the variable
  };
  assert.deepEqual(sessionOrigin(400, table(rows)), { pid: 200, startMs: 1_000_000 + 5000 });
  assert.deepEqual(sessionOrigin(300, table(rows)), { pid: 200, startMs: 1_000_000 + 5000 }, "a command that kept it: the same session");
  assert.equal(sessionOrigin(200, table(rows)), null, "Claude Code itself, or a terminal: no session above");
  assert.equal(sessionOrigin(400, { ...table(rows), bootMs: () => { throw new Error("no /proc"); } }), undefined, "a platform that cannot tell says so");
});

test("on this machine: no session above the test; under a session, the session's own process", { skip: IN_A_SESSION }, () => {
  assert.equal(sessionOrigin(), null);
  const probe = `import { sessionOrigin } from ${JSON.stringify(join(ROOT, "scripts/cli/session_origin.mjs"))}; const o = sessionOrigin(); console.log(JSON.stringify({ pid: o?.pid, ppid: process.ppid, startMs: o?.startMs }));`;
  const r = spawnSync(process.execPath, [SESSION, process.execPath, "--input-type=module", "-e", probe], { encoding: "utf-8" });
  const o = JSON.parse(r.stdout);
  assert.equal(o.pid, o.ppid, "the stand-in session, the probe's parent");
  assert.ok(Math.abs(o.startMs - Date.now()) < 60_000, "its start, read from the process table, is recent");
});

// ── the mode ─────────────────────────────────────────────────────────────

test("a direct write of the mode file is not the mode, and the refusal says why", { skip: IN_A_SESSION }, () => {
  off();
  freshRule();
  writeFileSync(join(proj, MODE_FILE), JSON.stringify({ on: true, by: "the agent", at: "2026-11-13T00:00:00.000Z" }) + "\n");
  assert.equal(autonomousMode(proj), false);
  assert.equal(autonomyState(proj).unconfirmed, true);
  assert.match(runAutonomous(["status", proj], null).text, /says on, but `autonomous on` did not write it/);
  pause(150);
  const r = ratifyUnderSession();
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /refused: `constraints ratify`.*Autonomous mode did not lift it: the autonomous mode file was not written by `autonomous on`/);
  assert.equal(ratified(), false);
});

test("a mode file edited after `autonomous on` is off", () => {
  off();
  assert.equal(runAutonomous(["on", proj], null).exitCode, 0);
  assert.equal(autonomousMode(proj), true);
  pause(20);
  writeFileSync(join(proj, MODE_FILE), readFileSync(join(proj, MODE_FILE), "utf-8"));
  assert.equal(autonomousMode(proj), false, "same bytes, new change time: the grant no longer names it");
});

test("turned on before the session started: the step is lifted", { skip: IN_A_SESSION }, () => {
  off();
  freshRule();
  assert.equal(runAutonomous(["on", proj], null).exitCode, 0);
  pause(150);
  const r = ratifyUnderSession();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(ratified(), true);
});

test("turned on after the session started: nothing is lifted for that session", { skip: IN_A_SESSION }, async () => {
  off();
  freshRule();
  assert.equal(liftCheck(proj, { pid: 1, startMs: Date.now() - 10_000 }).ok, false, "mode off");
  // the session starts first, its command runs later
  const child = spawn(process.execPath, [SESSION, "sh", "-c", 'sleep 1; exec "$@"', "sh", ...NODE, MAIN, "constraints", "ratify", "c1", "--root", proj], { cwd: proj });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  const done = new Promise((res) => child.on("exit", res));
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(runAutonomous(["on", proj], null).exitCode, 0, "a person turns it on while the session runs");
  assert.equal(await done, 1, stderr);
  assert.match(stderr, /Autonomous mode did not lift it: autonomous mode was turned on after this Claude Code session started/);
  assert.equal(ratified(), false);
  const late = liftCheck(proj, { pid: 1, startMs: Date.now() - 10_000 });
  assert.equal(late.ok, false);
  assert.equal(liftCheck(proj, { pid: 1, startMs: Date.now() + 10_000 }).ok, true, "a session that starts later gets it");
  assert.equal(liftCheck(proj, null).ok, false, "no session found above the command: nothing lifted");
  assert.equal(liftCheck(proj, undefined).ok, false, "cannot tell: nothing lifted");
});

test("`autonomous on|off` is refused inside a session, whatever the command's environment says", { skip: IN_A_SESSION }, () => {
  off();
  const inSession = { pid: 200, startMs: Date.now() - 10_000 };
  for (const sub of ["on", "off"]) {
    const r = runAutonomous([sub, proj], inSession);
    assert.equal(r.exitCode, 1);
    assert.match(r.text, new RegExp(`refused: \`autonomous ${sub}\` — autonomous mode is set from a terminal outside any Claude Code session`));
  }
  assert.equal(existsSync(join(proj, MODE_FILE)), false);
  // the real walk: code that never reads the environment, run under a session, is refused
  const probe = `import { runAutonomous } from ${JSON.stringify(join(ROOT, "scripts/cli/autonomous.mjs"))}; process.stdout.write(runAutonomous(["on", ${JSON.stringify(proj)}]).text);`;
  const r = spawnSync(process.execPath, [SESSION, ...NODE, "--input-type=module", "-e", probe], { encoding: "utf-8" });
  assert.match(r.stdout, /refused: `autonomous on`/, r.stderr);
  assert.equal(existsSync(join(proj, MODE_FILE)), false);
});
