// What a session is held to when the BASIS of its baseline moves (2026-11-29,
// scripts/cli/hook_baseline.mjs). A field session upgraded VibeGraph mid-way;
// the new version read two imports the old one could not, and the Stop hook
// then asked that session, every turn, to fix code it had never touched.
// The same happens when a person adds a rule mid-session over code that
// already breaks it. Driven through runHook on a copy of the fleet example.
//
//   npm run test:hooks-baseline
import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runHook } from "../scripts/cli/hooks.mjs";
import { decideDocTrust } from "../src/server/doc_trust.ts";
actAsPerson(); // these tests act as a person (scripts/cli/actor.mjs)

let base, root, rulesPath, rulesAtStart;
const DIRECT_NOTIFY = "\n\nfrom telemetry.alerts import notify\n\n\ndef page_direct(e):\n    notify(e)\n";
const SECOND_NOTIFY = "\n\ndef page_again(e):\n    notify(e)\n";
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-hooks-basis-"));
  root = join(base, "fleet");
  process.env.VG_CACHE_DIR = join(base, "cache");
  cpSync("examples/fleet-telemetry", root, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  decideDocTrust(root, "all", true, { who: "test" });
  const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
  rulesPath = join(root, ".vibegraph", "constraints.json");
  rulesAtStart = readFileSync(rulesPath, "utf-8");
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; delete process.env.VG_VERSION; });
beforeEach(() => {
  process.env.VG_VERSION = "1.0.0";
  writeFileSync(rulesPath, rulesAtStart);
  execFileSync("git", ["checkout", "-q", "--", "telemetry"], { cwd: root });
});

const hook = (event, input) => runHook(event, input, { absRoot: root, pipeline: {} });
const edit = (session, file) => hook("post-edit", { session_id: session, tool_name: "Edit", tool_input: { file_path: join(root, file) } });
const breakIt = (text = DIRECT_NOTIFY) => appendFileSync(join(root, "telemetry/ingest.py"), text);
/** The rule store without c3, and c3 itself, to add it back mid-session. */
const withoutC3 = () => {
  const store = JSON.parse(rulesAtStart);
  const list = Array.isArray(store) ? store : store.constraints;
  const kept = list.filter((c) => c.id !== "c3");
  writeFileSync(rulesPath, JSON.stringify(Array.isArray(store) ? kept : { ...store, constraints: kept }, null, 2));
};

test("the control: a finding that appears with the basis unmoved is still held at Stop", () => {
  hook("prompt", { session_id: "k", prompt: "tidy telemetry/export.py" });
  breakIt(); // no hook saw this edit; same tool, same rules
  const r = hook("stop", { session_id: "k" });
  assert.match(r.block, /\[c3\]/, "unchanged behaviour: the session is held to it");
});

test("an upgrade mid-session: what the new version newly sees does not hold the session", () => {
  hook("prompt", { session_id: "u", prompt: "tidy telemetry/export.py" });
  breakIt(); // stands for code the old version could not read as a break
  process.env.VG_VERSION = "1.0.1";
  const r = hook("stop", { session_id: "u" });
  assert.equal(r?.block, undefined, "no block for code the session never touched");
  assert.match(r.json.systemMessage, /\d+ finding\(s\) on c3 appeared because VibeGraph was upgraded during this session/);
  assert.equal(hook("stop", { session_id: "u" })?.block, undefined, "and it is said once, not every turn");
  assert.doesNotMatch(JSON.stringify(hook("stop", { session_id: "u" }) ?? {}), /upgraded/);
});

test("after the upgrade the session is still held to what IT breaks", () => {
  hook("prompt", { session_id: "v", prompt: "tidy telemetry/export.py" });
  breakIt();
  process.env.VG_VERSION = "1.0.1";
  hook("stop", { session_id: "v" });
  breakIt(SECOND_NOTIFY);
  const r = edit("v", "telemetry/ingest.py");
  assert.match(r.block, /VIOLATED at \S*page_again/, "the new offender blocks");
  // the verb's own sentence lists every offender; the finding is the new one only
  assert.doesNotMatch(r.block, /VIOLATED at \S*page_direct/, "the absorbed one is not this edit's");
});

test("a break the session already made is never forgiven by an upgrade", () => {
  hook("prompt", { session_id: "w", prompt: "add paging to telemetry/ingest.py" });
  breakIt();
  assert.match(edit("w", "telemetry/ingest.py").block, /\[c3\]/);
  process.env.VG_VERSION = "1.0.1";
  assert.match(hook("stop", { session_id: "w" }).block, /\[c3\]/, "seen as this session's before the upgrade: still held");
});

test("a rule added mid-session over code that already breaks it does not hold the session", () => {
  withoutC3();
  breakIt(); // the tree breaks c3 before c3 exists
  hook("prompt", { session_id: "r", prompt: "tidy telemetry/export.py" });
  assert.equal(hook("stop", { session_id: "r" })?.block, undefined);
  writeFileSync(rulesPath, rulesAtStart); // a person states c3
  const r = hook("stop", { session_id: "r" });
  assert.equal(r?.block, undefined, "the rule is new; the code is not this session's");
  assert.match(r.json.systemMessage, /on c3 appeared because a rule was added or changed during this session/);
  breakIt(SECOND_NOTIFY);
  assert.match(edit("r", "telemetry/ingest.py").block, /page_again/, "a break made after the rule exists blocks");
});
