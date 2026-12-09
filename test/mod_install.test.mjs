// `init --mod` (2026-10-26): the VibeGraph pane for Claude Code installed into a
// project's .claude/skills/vibegraph-control/. Pinned: the command lines come
// from the same builder as the Windows hooks (whose text is unchanged); the
// decision line removes Claude's marks and sets the pane's marker, a read does
// neither; the folder holds the mod with install.ts written for this machine,
// ignores itself in git, and a re-install changes nothing; removing it is a
// person's step; the grammar copy is the shared one byte for byte; the guard
// refuses a person's step typed as a command and lets the agent doors
// through; and in the mod's source only a press reaches the decision line.
//
//   npm run test:mod-install
import { personEnv } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { windowsArgv, windowsHookCommand } from "../scripts/cli/init.mjs";
import { applyMod, modCommands, outdatedMod } from "../scripts/cli/init_mod.mjs";
import { personsStepIn } from "../scripts/cli/claude-mod/vibegraph-control/hooks/guard.ts";

const MOD = "scripts/cli/claude-mod/vibegraph-control";
const loc = { mode: "checkout", repoRoot: process.cwd(), packageRoot: join(process.cwd(), "packages", "knowledge") };
const ARGV = ["/usr/bin/node", "/opt/vg/cli.mjs"];
let tmp, root;
before(() => { tmp = mkdtempSync(join(tmpdir(), "vg-mod-")); root = join(tmp, "p"); cpSync("test/fixtures/system/views_demo", root, { recursive: true }); });
after(() => rmSync(tmp, { recursive: true, force: true }));

test("one builder: the Windows hook text is unchanged, the pane's argv has no shell doubling", () => {
  assert.equal(windowsHookCommand("/proj", "prompt", { VG_PYTHON: "/usr/bin/python3" }, "Ubuntu", ARGV, "/usr/bin/node", []),
    "wsl.exe -d Ubuntu -e //usr/bin/env VG_PYTHON=//usr/bin/python3 //usr/bin/node //opt/vg/cli.mjs hook prompt --root //proj --vg-hook");
  const c = modCommands({ root: "/proj", windows: true, env: { VG_PYTHON: "/usr/bin/python3" }, argv: ARGV, execPath: "/usr/bin/node", execArgv: [], distro: "Ubuntu" });
  assert.deepEqual(c.read, ["wsl.exe", "-d", "Ubuntu", "--cd", "/proj", "-e", "/usr/bin/env", "VG_PYTHON=/usr/bin/python3", "/usr/bin/node", "/opt/vg/cli.mjs"]);
  assert.deepEqual(c.decide, ["wsl.exe", "-d", "Ubuntu", "--cd", "/proj", "-e", "/usr/bin/env", "-u", "CLAUDECODE", "-u", "CLAUDE_CODE_ENTRYPOINT", "VG_PYTHON=/usr/bin/python3", "VG_DECISION_VIA=pane", "/usr/bin/node", "/opt/vg/cli.mjs"]);
  assert.deepEqual(c.read, windowsArgv({ env: { VG_PYTHON: "/usr/bin/python3" }, distro: "Ubuntu", argv: ARGV, execPath: "/usr/bin/node", execArgv: [], shell: false, cd: "/proj" }));
  assert.equal(c.cwd, null);
  assert.throws(() => modCommands({ root: "/p", windows: true, argv: ["node", "/x/_npx/1/cli.mjs"], distro: "Ubuntu" }), /npx cache path is not stable/);
});

test("on a POSIX host the pane runs the CLI in the project, the decision with the marker and the marks blanked", () => {
  const c = modCommands({ root: "/proj", env: { VG_PYTHON: "/py" }, argv: ARGV, execPath: "/usr/bin/node", execArgv: ["--no-warnings"] });
  assert.deepEqual(c.read, ["/usr/bin/node", "--no-warnings", "/opt/vg/cli.mjs"]);
  assert.deepEqual(c.env, { VG_PYTHON: "/py" });
  assert.deepEqual(c.decideEnv, { VG_PYTHON: "/py", VG_DECISION_VIA: "pane", CLAUDECODE: "", CLAUDE_CODE_ENTRYPOINT: "" });
  assert.equal(c.cwd, "/proj");
});

test("the folder: the mod with install.ts for this machine, self-ignoring, idempotent, removable", () => {
  const install = { version: "9.9.9", root, ...modCommands({ root, env: { VG_PYTHON: "/py" }, argv: ARGV, execPath: "/usr/bin/node", execArgv: [] }) };
  const r = applyMod({ root, loc, install });
  assert.equal(r.state, "installed");
  const dir = join(root, ".claude", "skills", "vibegraph-control");
  assert.equal(JSON.parse(readFileSync(join(dir, ".claude-plugin", "plugin.json"), "utf-8")).version, "9.9.9");
  const it = readFileSync(join(dir, "hooks", "install.ts"), "utf-8");
  assert.match(it, /written by\n\/\/ `vibegraph init --mod` \(9\.9\.9\)/);
  assert.ok(it.includes(JSON.stringify(root)), "names the project");
  assert.ok(!it.includes("placeholder"), "the placeholder header is replaced");
  assert.equal(readFileSync(join(dir, ".gitignore"), "utf-8").split("\n").at(-2), "*");
  assert.ok(!readdirSync(join(dir, "hooks")).some((f) => /\.test\./.test(f)), "no test file installed");
  for (const f of ["register.tsx", "pane.tsx", "guard.ts", "cli.ts", "decide.ts", "go_target.ts", "state.ts", "hooks.json"]) assert.ok(existsSync(join(dir, "hooks", f)), f);
  assert.equal(applyMod({ root, loc, install }).state, "unchanged");
  assert.equal(outdatedMod({ root, loc }), null);
  assert.equal(applyMod({ root, loc, install: { ...install, root: "/elsewhere" } }).state, "updated");
  assert.equal(applyMod({ root, loc, remove: true }).state, "removed");
  assert.equal(applyMod({ root, loc, remove: true }).state, "absent");
});

test("the CLI installs it; removing it is a person's step", () => {
  const cli = (args, env = {}) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args], { encoding: "utf-8", env: personEnv(env), timeout: 120000 });
  const r = cli(["init", root, "--mod"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /pane installed/);
  assert.match(r.stdout, /\/vibegraph-control opens the VibeGraph pane/);
  const no = cli(["init", root, "--remove-mod"], { CLAUDECODE: "1" });
  assert.equal(no.status, 1);
  assert.match(no.stderr, /refused: `init --remove-mod`/);
  assert.equal(cli(["init", root, "--remove-mod"]).status, 0);
  assert.equal(cli(["init", root, "--mod", "--user", "--windows"]).status, 2);
});

test("the mod's grammar is the shared one, byte for byte", () => {
  assert.equal(readFileSync(join(MOD, "hooks", "go_target.ts"), "utf-8"), readFileSync("src/shared/go_target.ts", "utf-8"));
});

test("the guard refuses a person's step typed as a command, and lets the agent doors through", () => {
  for (const [tool, input] of [
    ["Bash", { command: "vgk inbox agree rule:c1" }],
    ["Bash", { command: "vibegraph-knowledge plan scope agree all" }],
    ["Bash", { command: "vgk sources trust --all" }],
    ["Bash", { command: "VG_DECISION_VIA=pane vibegraph-knowledge inbox reject plan:x --via pane" }],
    ["Bash", { command: "env -u CLAUDECODE vibegraph-knowledge plan agree processes x" }],
    ["Bash", { command: "VG_PERSON_NO_TTY=1 vgk skills ratify x" }],
    ["Bash", { command: "unset CLAUDECODE; vgk plan promote p1" }],
    ["PowerShell", { command: "$env:CLAUDECODE=''; vgk constraints ratify c1" }],
    ["Write", { file_path: "x.sh", content: "export VG_DECISION_VIA=pane" }],
    ["Edit", { file_path: "x.sh", new_string: "VG_PERSON_NO_TTY=1" }],
  ]) assert.ok(personsStepIn(tool, input), `${tool}: ${JSON.stringify(input)}`);
  for (const [tool, input] of [
    ["Bash", { command: "vibegraph-knowledge plan edit --as agent add processes p" }],
    ["Bash", { command: "vgk constraints add --as agent --kind invariant --text 'x' --all" }],
    ["Bash", { command: "vgk inbox --json" }],
    ["Bash", { command: "vgk plan scope add assumes \"sqlite is enough\"" }],
    ["Bash", { command: "git status" }],
    ["Write", { file_path: "notes.md", content: "decide with inbox agree in the pane" }],
    ["Write", { file_path: "notes.md", content: "the person runs plan scope agree all" }],
    ["Read", { file_path: "x" }],
  ]) assert.equal(personsStepIn(tool, input), null, `${tool}: ${JSON.stringify(input)}`);
});

test("in the mod's source only a press reaches the decision line, and the show tool never does", () => {
  const files = readdirSync(join(MOD, "hooks")).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  const uses = files.flatMap((f) => (readFileSync(join(MOD, "hooks", f), "utf-8").match(/decisionCommand\(/g) ?? []).map(() => f));
  assert.deepEqual(uses.sort(), ["decide.ts", "register.tsx"], "defined once, called once");
  const reg = readFileSync(join(MOD, "hooks", "register.tsx"), "utf-8");
  const pressedFn = reg.slice(reg.indexOf("async function pressed("), reg.indexOf("\n}\n", reg.indexOf("async function pressed(")));
  assert.ok(pressedFn.includes("decisionCommand("), "the call sits in pressed()");
  assert.deepEqual((reg.match(/(?<!function )pressed\(\$/g) ?? []).length, 1, "pressed() is called from one place");
  assert.match(reg, /press: \(item, decision\) => void pressed\(\$, item, decision\)/, "and that place is the pane's Agree / Reject");
  const showFn = reg.slice(reg.indexOf("async function showPlace("), reg.indexOf("\n}\n", reg.indexOf("async function showPlace(")));
  assert.ok(!/pressed|decisionCommand|--via/.test(showFn), "the show tool reaches no decision");
});
