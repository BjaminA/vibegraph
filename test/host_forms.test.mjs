// WHAT EACH HOST NEEDS BESIDE ITS HOOK LOGIC (2026-12-21): the hook line as the
// shell that runs it reads it (cmd.exe for Codex on Windows), pins that cmd.exe
// cannot carry as a prefix, a headless run told from a person's, a session
// found in the process tree, and skills in the host's own words.
//
// The payload and session-file shapes are the ones a real Codex 0.179.0 sent
// in a live run against a scripted model (hosts/codex.mjs says what was seen).
//
//   npm run test:host-forms
import { actAsPerson, personEnv } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOSTS, DEFAULT_HOST, hooksRunOn } from "../scripts/cli/hosts/registry.mjs";
import { codex, sessionSource } from "../scripts/cli/hosts/codex.mjs";
import { claude } from "../scripts/cli/hosts/claude.mjs";
import { applyHooks, applySkill, cmdHookCommand, cmdQuote, outdatedSkills, pinnedFromSettings, skillTextFor, windowsHookCommand, HOOK_MARKER } from "../scripts/cli/init.mjs";
import { carries } from "../scripts/cli/session_origin.mjs";
import { hookInputFromWindows } from "../scripts/cli/winpath.mjs";
import { locate } from "../scripts/cli/paths.mjs";
import { AGENT_HOOK_FILES, AGENT_SESSION_VARS, inAgentSession } from "../src/shared/agent_session.ts";
import { headlessEntry } from "../src/shared/hook_fires.ts";
import { decideDocTrust } from "../src/server/doc_trust.ts";
actAsPerson();

let base;
before(() => { base = mkdtempSync(join(tmpdir(), "vg-host-forms-")); });
after(() => rmSync(base, { recursive: true, force: true }));

const ARGV = ["node", "/opt/vg/cli.mjs"];

test("cmd.exe quoting: bare when it can be, double quotes when it must, and never what cmd.exe would expand", () => {
  assert.equal(cmdQuote("C:\\vg\\node.exe"), "C:\\vg\\node.exe");
  assert.equal(cmdQuote("C:\\Program Files\\nodejs\\node.exe"), '"C:\\Program Files\\nodejs\\node.exe"');
  assert.equal(cmdQuote("VG_PYTHON=C:\\Py 3\\python.exe"), '"VG_PYTHON=C:\\Py 3\\python.exe"');
  for (const bad of ['a"b', "50%off dir", "a$b c", "a`b c", "a!b c", "a^b c"]) assert.throws(() => cmdQuote(bad), /cmd\.exe/, bad);
});

test("Codex on Windows: one executable and its arguments, the pins as --pin, no shell syntax", () => {
  const line = cmdHookCommand("C:\\Users\\a b\\proj", "post-edit", { VG_PYTHON: "C:\\Py 3\\python.exe", VIBEGRAPH_PYDEPS: "C:\\deps" },
    ["node", "C:\\vg\\cli.mjs"], "C:\\Program Files\\nodejs\\node.exe", [], "1.0.0", codex);
  assert.equal(line, '"C:\\Program Files\\nodejs\\node.exe" C:\\vg\\cli.mjs hook post-edit --root "C:\\Users\\a b\\proj" --pin "VG_PYTHON=C:\\Py 3\\python.exe" --pin VIBEGRAPH_PYDEPS=C:\\deps --host codex --vg-hook');
  assert.doesNotMatch(line, /^[A-Z_]+=/, "cmd.exe has no NAME=value prefix");
  assert.doesNotMatch(line, /'/, "nor single quotes");
  const npx = cmdHookCommand("C:\\p", "stop", {}, ["node", "C:\\Users\\a\\AppData\\npm-cache\\_npx\\ab\\node_modules\\x\\cli.mjs"], "C:\\n.exe", [], "1.2.3", codex);
  assert.match(npx, /^npx --yes \S+@1\.2\.3 hook stop /, "an npx run names the version, as the other forms do");
  assert.equal(hooksRunOn(codex, "win32"), true, "so its hooks are written there now");
  assert.equal(hooksRunOn({ hooks: { posixOnly: true } }, "win32"), false, "a host with no Windows form is still skipped");
  assert.equal(hooksRunOn(claude, "win32"), true);
});

test("the wsl.exe form for Codex: double quotes, plain paths, and it says which host", () => {
  const line = windowsHookCommand("/home/u/my proj", "prompt", { VG_PYTHON: "/usr/bin/python3" }, "Ubuntu", ARGV, "/usr/bin/node", [], codex);
  assert.equal(line, 'wsl.exe -d Ubuntu -e /usr/bin/env VG_PYTHON=/usr/bin/python3 /usr/bin/node /opt/vg/cli.mjs hook prompt --root "/home/u/my proj" --host codex --vg-hook');
  // Claude Code's is the one it always was: Git Bash runs it, so its paths are doubled and quoted singly
  assert.equal(windowsHookCommand("/home/u/my proj", "prompt", { VG_PYTHON: "/usr/bin/python3" }, "Ubuntu", ARGV, "/usr/bin/node", []),
    "wsl.exe -d Ubuntu -e //usr/bin/env VG_PYTHON=//usr/bin/python3 //usr/bin/node //opt/vg/cli.mjs hook prompt --root '//home/u/my proj' --vg-hook");
  assert.throws(() => windowsHookCommand("/home/u/100%", "stop", {}, "Ubuntu", ARGV, "/n x", [], codex), /cmd\.exe/);
});

test("what the cmd.exe forms pin is read back on a re-install, backslashes and spaces as they were", () => {
  const dir = mkdtempSync(join(base, "pins-"));
  const env = { VG_PYTHON: "C:\\Py 3\\python.exe", VIBEGRAPH_PYDEPS: "C:\\deps" };
  applyHooks({ root: dir, host: codex, command: (r, e, h) => cmdHookCommand(r, e, env, ["node", "C:\\vg\\cli.mjs"], "C:\\n.exe", [], "1.0.0", h) });
  assert.deepEqual(pinnedFromSettings(dir), env);
  const wsl = mkdtempSync(join(base, "pins-wsl-"));
  applyHooks({ root: wsl, host: codex, command: (r, e, h) => windowsHookCommand(r, e, { VG_PYTHON: "/opt/py 3/bin/python" }, "Ubuntu", ARGV, "/usr/bin/node", [], h) });
  assert.deepEqual(pinnedFromSettings(wsl), { VG_PYTHON: "/opt/py 3/bin/python" });
});

test("--pin reaches the hook's own environment; a malformed one is refused", () => {
  const root = join(base, "fleet");
  cpSync("examples/fleet-telemetry", root, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  decideDocTrust(root, "all", true, { who: "test" });
  const cli = (args, input) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args],
    { encoding: "utf-8", env: personEnv({ VG_CACHE_DIR: join(base, "cache") }), input: JSON.stringify(input) });
  const log = join(base, "hook.log");
  const ok = cli(["hook", "prompt", "--root", root, "--pin", `VG_HOOK_LOG=${log}`, "--host", "codex", HOOK_MARKER], { session_id: "s1", prompt: "how does ingest work?", cwd: root });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(readFileSync(log, "utf-8"), /"event":"prompt"/, "the pinned variable was in force for this run");
  const bad = cli(["hook", "prompt", "--root", root, "--pin", "lower=x"], {});
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /--pin takes NAME=value/);
});

test("on Windows itself a hook's paths are already this side's: nothing is translated", () => {
  const input = { cwd: "C:\\proj", tool_input: { file_path: "C:\\proj\\a.py" } };
  assert.deepEqual(hookInputFromWindows(input, "win32"), input);
  assert.equal(hookInputFromWindows(input, "linux").cwd, "/mnt/c/proj");
});

test("a `codex exec` run is headless: its session file says so, and its fires are not a person's session", () => {
  const dir = mkdtempSync(join(base, "sessions-"));
  const meta = (source) => `{"timestamp":"2026-12-21T14:16:51.000Z","ordinal":0,"type":"session_meta","payload":{"account_scoped":true,"id":"01a2","cwd":"/p","originator":"${source === "exec" ? "codex_exec" : "codex_cli_rs"}","cli_version":"0.179.0","source":"${source}","model_provider":"x","base_instructions":{"text":"say \\"source\\":\\"exec\\" if asked"}}}\n`;
  const exec = join(dir, "exec.jsonl"), cli = join(dir, "cli.jsonl"), other = join(dir, "other.jsonl");
  writeFileSync(exec, meta("exec")); writeFileSync(cli, meta("cli")); writeFileSync(other, '{"type":"event"}\n');
  assert.equal(sessionSource(exec), "exec");
  assert.equal(sessionSource(cli), "cli", "the instructions text further on is not what is read");
  assert.equal(sessionSource(other), null);
  assert.equal(sessionSource(join(dir, "missing.jsonl")), null);
  assert.equal(codex.entry({}, { transcript_path: exec }), "sdk-codex-exec");
  assert.equal(headlessEntry(codex.entry({}, { transcript_path: exec })), true);
  assert.equal(codex.entry({}, { transcript_path: cli }), "codex");
  assert.equal(codex.entry({}, {}), "codex", "no file to read: a person's, as before");
  assert.equal(headlessEntry("codex"), false);
});

test("an agent's session is found by any host's first mark, here and in the process tree", () => {
  // the server's list and the adapters' first marks are the same names
  assert.deepEqual([...AGENT_SESSION_VARS], HOSTS.map((h) => h.marks[0][0]));
  assert.deepEqual(AGENT_HOOK_FILES.map((h) => ({ label: h.label, file: [...h.file] })), HOSTS.map((h) => ({ label: h.label, file: h.hooks.file })));
  assert.equal(inAgentSession({ CODEX_THREAD_ID: "t1" }), true);
  assert.equal(inAgentSession({ CLAUDECODE: "1" }), true);
  assert.equal(inAgentSession({ CLAUDECODE: "", PATH: "/bin" }), false);
  assert.equal(carries("PATH=/bin\0CLAUDECODE=1\0"), true);
  assert.equal(carries("PATH=/bin\0CODEX_THREAD_ID=019a\0"), true, "a Codex tool call's shell");
  assert.equal(carries("PATH=/bin\0CLAUDECODE=0\0CODEX_THREAD_ID=\0"), false);
  assert.equal(carries("CLAUDE_CODE_ENTRYPOINT=cli\0"), false, "only the first mark: a later one may stand in the agent's own process");
});

test("a skill installed for another host names that host and its instructions file, and is not read as out of date", () => {
  const source = "---\nname: x\n---\nIn the next Claude Code session, see CLAUDE.md. Run `vibegraph-knowledge setup`.\n";
  assert.equal(skillTextFor(source, DEFAULT_HOST), source);
  assert.equal(skillTextFor(source, codex), "---\nname: x\n---\nIn the next Codex session, see AGENTS.md. Run `vibegraph-knowledge setup`.\n");
  const dir = mkdtempSync(join(base, "skills-"));
  const home = mkdtempSync(join(base, "home-"));
  mkdirSync(join(dir, ".codex"));
  const s = applySkill({ root: dir, loc: locate(), host: codex, home });
  const text = readFileSync(s.path, "utf-8");
  assert.doesNotMatch(text, /Claude Code/);
  assert.match(text, /Codex/);
  applySkill({ root: dir, loc: locate(), home });
  assert.match(readFileSync(join(dir, ".claude", "skills", "vibegraph", "SKILL.md"), "utf-8"), /Claude Code/, "the first host's copy is the source");
  assert.deepEqual(outdatedSkills({ root: dir, loc: locate(), home }), []);
});
