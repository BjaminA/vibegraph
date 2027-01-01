// What the mode means for THIS command (2026-12-21, field report from a native
// Windows project): the mode file was on, so setup told the agent to take the
// "Claude (auto)" steps, and every one was refused, because on Windows the
// session above a command cannot be found and the lift (liftCheck) needs it.
// The messages now say what the lift will do: `delegation()` answers
// enabledByOwner / canDelegate / limitation, setup and its JSON use it, the
// CLI's who-decides wording asks the same check, and `autonomous status` says
// it. The token route (answer your own prompt) stays on the mode file: it
// decides nothing.
//
// Every root names its own cache (config.json cacheDir), so the grant
// `autonomous on` writes never touches the real cache.

import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setAutonomousMode, inSessionAutonomous, agentAnswersItself } from "../src/server/autonomy.ts";
import { delegation, runAutonomous } from "../scripts/cli/autonomous.mjs";
import { setupText } from "../scripts/cli/setup.mjs";

const tmp = mkdtempSync(join(tmpdir(), "vg-deleg-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
function project(on) {
  const root = join(tmp, `p${++n}`);
  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph", "config.json"), JSON.stringify({ cacheDir: join(tmp, `cache${n}`) }) + "\n");
  if (on) setAutonomousMode(root, true, "a person");
  return root;
}
const later = () => ({ pid: 4242, startMs: Date.now() + 5000 });

test("on, where the session cannot be found (Windows): enabled, but it cannot delegate, and says why", () => {
  const root = project(true);
  assert.deepEqual(delegation(root, undefined), { enabledByOwner: true, canDelegate: false, limitation: "this platform cannot tell which session runs the command, so autonomous mode lifts nothing here" });
  assert.match(delegation(root, null).limitation, /no Claude Code session was found/);
  assert.deepEqual(delegation(root, later()), { enabledByOwner: true, canDelegate: true, limitation: "" });
  assert.deepEqual(delegation(project(false), later()), { enabledByOwner: false, canDelegate: false, limitation: "" });
});

test("autonomous status says what the mode does for this command", () => {
  const root = project(true);
  assert.match(runAutonomous(["status", root], undefined).text, /ON.*lifts nothing for this command: this platform cannot tell/);
  assert.match(runAutonomous(["status", root], later()).text, /this session may take the lifted steps/);
  assert.doesNotMatch(runAutonomous(["status", root], null).text, /this command|this session/, "a person at a terminal: the plain status");
});

test("setup: when the mode cannot delegate, the steps stay a person's and a note says why", () => {
  const state = { done: 0, of: 1, next: { id: "rules", title: "Rules" }, steps: [{ id: "rules", title: "Rules", status: "todo", facts: [], commands: [{ run: "vibegraph-knowledge constraints ratify <id>", who: "you", why: "w" }] }] };
  const text = setupText(state, "/p", null, [], false, "this platform cannot tell which session runs the command, so autonomous mode lifts nothing here");
  assert.match(text, /you:\s+vibegraph-knowledge constraints ratify/);
  assert.match(text, /note: autonomous mode is ON for this project, but it lifts nothing for this command: this platform cannot tell/);
  assert.doesNotMatch(text, /no person is in the loop/);
  assert.doesNotMatch(setupText(state, "/p"), /note: autonomous mode/, "mode off: no note");
});

test("the who-decides wording asks the lift; the token route stays on the mode file", () => {
  // this test process has no agent session above it, so the lift fails here
  const root = project(true);
  const env = { CLAUDECODE: "1" };
  assert.equal(agentAnswersItself(root, env), true, "the agent still answers its own prompt");
  assert.equal(inSessionAutonomous(root, env), false, "but no message tells it the decision is its own");
});
