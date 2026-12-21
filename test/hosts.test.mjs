// THE HOST REGISTRY (2026-12-19): one adapter per coding agent, the same hook
// logic for each. Codex is driven here the way Codex drives a hook: its own
// payload on stdin (an `apply_patch` whose files are named inside the patch),
// its own marks in the environment, its own files on disk. No Codex is run:
// the shapes are the ones its documentation and source state (hosts/codex.mjs).
//
//   npm run test:hosts
import { actAsPerson, personEnv } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOSTS, DEFAULT_HOST, fireKey, hooksRunOn, hostById, hostForHook, hostFromEnv, hostMark, hostsFor, hostsFromFlag } from "../scripts/cli/hosts/registry.mjs";
import { codex, patchFiles } from "../scripts/cli/hosts/codex.mjs";
import { claude } from "../scripts/cli/hosts/claude.mjs";
import { actorOf, isAgentRun, personRefusal, PERSONS_STEP } from "../scripts/cli/actor.mjs";
import { applyHooks, applyInit, applySkill, hookCommand, pinnedFromSettings, BEGIN, HOOK_MARKER } from "../scripts/cli/init.mjs";
import { doctorReport, recordFired } from "../scripts/cli/hook_tools.mjs";
import { runHook, INLINE_CAP } from "../scripts/cli/hooks.mjs";
import { locate } from "../scripts/cli/paths.mjs";
import { decideDocTrust } from "../src/server/doc_trust.ts";
import { platformThatProvides } from "../src/shared/platform_env.ts";
actAsPerson();

let base, root;
const DIRECT_NOTIFY = "\n\nfrom telemetry.alerts import notify\n\n\ndef page_direct(e):\n    notify(e)\n";
const patch = (...files) => ["*** Begin Patch", ...files.flatMap(([op, path]) => [`*** ${op} File: ${path}`, "@@", "+x"]), "*** End Patch"].join("\n");
const cli = (args, input, extra = {}) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args],
  { encoding: "utf-8", env: personEnv({ VG_CACHE_DIR: join(base, "cache"), ...extra }), ...(input === undefined ? {} : { input: JSON.stringify(input) }) });

before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-hosts-"));
  root = join(base, "fleet");
  process.env.VG_CACHE_DIR = join(base, "cache");
  cpSync("examples/fleet-telemetry", root, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  decideDocTrust(root, "all", true, { who: "test" });
  const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("the registry: every host answers the same questions, and nothing else names one", () => {
  assert.deepEqual(HOSTS.map((h) => h.id), ["claude", "codex"]);
  for (const h of HOSTS) {
    for (const k of ["label", "instructionsFile", "inlineCap"]) assert.ok(h[k], `${h.id}.${k}`);
    for (const k of ["normalize", "reply", "entry", "skillCall"]) assert.equal(typeof h[k], "function", `${h.id}.${k}`);
    assert.deepEqual(h.hooks.specs.map((s) => s.event), ["session-start", "prompt", "post-edit", "stop"], `${h.id}: the four events`);
    assert.ok(h.inlineCap <= INLINE_CAP, "no host is sent more than the logic budgets for");
  }
  assert.equal(hostById("codex"), codex);
  assert.equal(hostById("cursor"), null);
});

test("who is running: each host's marks, and a person's shell has none", () => {
  assert.equal(hostFromEnv({}), null);
  assert.equal(hostFromEnv({ CLAUDECODE: "1" }), claude);
  assert.equal(hostFromEnv({ CLAUDE_CODE_ENTRYPOINT: "cli" }), claude);
  assert.equal(hostFromEnv({ CODEX_THREAD_ID: "0199a213" }), codex);
  assert.equal(hostFromEnv({ CODEX_SESSION_ID: "s" }), codex);
  assert.equal(hostFromEnv({ CODEX_CI: "1" }), codex);
  assert.equal(hostFromEnv({ CODEX_CI: "0", CLAUDECODE: "0" }), null, "a mark counts only at the value the host sets");
  assert.deepEqual(hostMark({ CODEX_THREAD_ID: "t" }).name, "CODEX_THREAD_ID");
  assert.equal(platformThatProvides("CODEX_THREAD_ID"), "Codex", "and the environment census does not call it undeclared configuration");
});

test("a person's step is refused under Codex, by name, and its records are a model's", () => {
  const io = { stdinTTY: true };
  assert.equal(isAgentRun({ CODEX_THREAD_ID: "t" }), true);
  const why = personRefusal({ CODEX_THREAD_ID: "t" }, io);
  assert.match(why, /Codex is running this command \(CODEX_THREAD_ID is set\)/);
  assert.equal(actorOf({ CODEX_CI: "1" }, io), "agent");
  assert.equal(personRefusal({ CLAUDECODE: "1" }, io), PERSONS_STEP, "Claude Code's refusal reads as it did");
  assert.equal(personRefusal({}, io), null);
  // the real CLI: a rule cannot be ratified from a Codex session
  const r = cli(["constraints", "ratify", "c1", root], undefined, { CODEX_THREAD_ID: "0199a213", VG_PERSON_NO_TTY: "1" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /person's step, and Codex is running this command/);
});

test("which hosts a project is set up for: the one running the command and the ones it has files of", () => {
  const dir = mkdtempSync(join(base, "detect-"));
  assert.deepEqual(hostsFor(dir, {}), [claude], "nothing to go on: the first host");
  assert.deepEqual(hostsFor(dir, { CODEX_THREAD_ID: "t" }), [codex], "run by Codex: Codex");
  writeFileSync(join(dir, "AGENTS.md"), "# ours\n");
  // AGENTS.md is read by other tools too: from a person's terminal it ADDS Codex.
  // (It replaced Claude Code until 2026-12-21: a project with AGENTS.md lost its Claude Code setup.)
  assert.deepEqual(hostsFor(dir, {}), [claude, codex]);
  assert.deepEqual(hostsFor(dir, { CODEX_THREAD_ID: "t" }), [codex], "run by Codex, the shared file adds nobody");
  assert.deepEqual(hostsFor(dir, { CLAUDECODE: "1" }), [claude, codex], "run by Claude Code, it still adds Codex");
  mkdirSync(join(dir, ".claude"));
  assert.deepEqual(hostsFor(dir, {}), [claude, codex]);
  const own = mkdtempSync(join(base, "detect-own-"));
  mkdirSync(join(own, ".codex"));
  assert.deepEqual(hostsFor(own, {}), [codex], "a folder only Codex reads says Codex, and only Codex");
  // Codex on Windows runs hooks through cmd.exe: it gets a line written for it (test:host-forms)
  assert.equal(hooksRunOn(codex, "win32"), true);
  assert.equal(hooksRunOn(codex, "linux"), true);
  assert.equal(hooksRunOn(claude, "win32"), true, "Claude Code runs hooks through Git Bash there");
  assert.deepEqual(hostsFromFlag("codex", dir, {}), [codex]);
  assert.deepEqual(hostsFromFlag("all", dir, {}), HOSTS);
  assert.deepEqual(hostsFromFlag("codex,claude", dir, {}), [claude, codex], "registry order, whatever was typed");
  assert.throws(() => hostsFromFlag("cursor", dir, {}), /unknown: cursor/);
  assert.equal(hostForHook(undefined, {}), claude, "a hook installed before hosts existed is Claude Code's");
  assert.equal(hostForHook("codex", { CLAUDECODE: "1" }), codex, "the installed command's word outranks the environment");
  assert.throws(() => hostForHook("cursor", {}), /--host must be one of/);
});

test("Codex's edit payload: the files are read out of the patch", () => {
  assert.deepEqual(patchFiles({ command: patch(["Update", "a.py"], ["Add", "b/c.py"]) }).files, [{ op: "Update", path: "a.py" }, { op: "Add", path: "b/c.py" }]);
  const one = codex.normalize({ session_id: "s", cwd: "/proj/sub", tool_name: "apply_patch", tool_input: { command: patch(["Update", "a.py"]) } });
  assert.equal(one.tool_name, "Edit");
  assert.equal(one.tool_input.file_path, "/proj/sub/a.py", "relative to the session's folder, which need not be the root");
  assert.equal(codex.normalize({ cwd: "/p", tool_name: "apply_patch", tool_input: { command: patch(["Update", "/abs/a.py"]) } }).tool_input.file_path, "/abs/a.py");
  const many = codex.normalize({ cwd: "/p", tool_name: "apply_patch", tool_input: { command: patch(["Update", "a.py"], ["Update", "b.py"]) } });
  assert.equal(many.tool_name, "Bash", "several files: every changed source file, as after a shell edit");
  assert.equal(codex.normalize({ cwd: "/p", tool_name: "apply_patch", tool_input: { command: patch(["Delete", "a.py"]) } }).tool_name, "Bash");
  assert.equal(codex.normalize({ cwd: "/p", tool_name: "apply_patch", tool_input: { command: `${patch(["Update", "a.py"])}\n*** Move to: b.py` } }).tool_name, "Bash");
  assert.equal(codex.normalize({ cwd: "/p", tool_name: "apply_patch", tool_input: { command: "no file lines" } }).tool_name, "Bash", "a patch it cannot read is never skipped");
  const shell = { cwd: "/p", tool_name: "Bash", tool_input: { command: "ls" } };
  assert.equal(codex.normalize(shell), shell);
  const prompt = { session_id: "s", prompt: "hello" };
  assert.equal(codex.normalize(prompt), prompt);
  assert.deepEqual(codex.reply("stop", null), { json: {} }, "a Stop hook must answer in JSON");
  assert.equal(codex.reply("post-edit", null), null);
  assert.equal(claude.normalize(shell), shell);
  assert.equal(claude.reply("stop", null), null);
});

test("the hooks are written to each host's own file, in its own words, and taken out alone", () => {
  const dir = mkdtempSync(join(base, "install-"));
  mkdirSync(join(dir, ".codex"));
  const theirs = { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "their-policy" }] }], Stop: [{ hooks: [{ type: "command", command: "their-stop" }] }] } };
  writeFileSync(join(dir, ".codex", "hooks.json"), JSON.stringify(theirs));
  const command = (r, e, host) => hookCommand(r, e, { VG_PYTHON: "/usr/bin/python3" }, ["node", "/opt/vg/cli.mjs"], "/usr/bin/node", [], "1.0.0", host);

  const c = applyHooks({ root: dir, host: codex, command });
  assert.equal(c.path, join(dir, ".codex", "hooks.json"));
  assert.equal(c.state, "installed");
  const written = JSON.parse(readFileSync(c.path, "utf-8")).hooks;
  assert.deepEqual(Object.keys(written).sort(), ["PostToolUse", "PreToolUse", "SessionStart", "Stop", "UserPromptSubmit"]);
  assert.equal(written.PostToolUse[0].matcher, "Bash|apply_patch|Edit|Write");
  assert.match(written.PostToolUse[0].hooks[0].command, /hook post-edit --root ".*" --host codex --vg-hook$/);
  assert.equal(written.PreToolUse[0].hooks[0].command, "their-policy", "the project's own hooks stay");
  assert.equal(written.Stop.length, 2);

  const k = applyHooks({ root: dir, command });
  assert.equal(k.path, join(dir, ".claude", "settings.local.json"));
  const claudeCmd = JSON.parse(readFileSync(k.path, "utf-8")).hooks.Stop[0].hooks[0].command;
  assert.doesNotMatch(claudeCmd, /--host/, "Claude Code's command is the one it always was");
  assert.ok(claudeCmd.endsWith(HOOK_MARKER));
  assert.deepEqual(pinnedFromSettings(dir), { VG_PYTHON: "/usr/bin/python3" });

  assert.equal(applyHooks({ root: dir, host: codex, command }).state, "unchanged", "a re-run replaces, never doubles");
  assert.equal(applyHooks({ root: dir, host: codex, remove: true }).state, "removed");
  assert.deepEqual(JSON.parse(readFileSync(c.path, "utf-8")), theirs, "exactly ours are taken out");
  assert.ok(JSON.parse(readFileSync(k.path, "utf-8")).hooks.Stop, "and the other host's are untouched");
});

test("the instructions block and the skills go where each host reads them", () => {
  const dir = mkdtempSync(join(base, "files-"));
  const a = applyInit({ root: dir, file: codex.instructionsFile });
  assert.equal(a.paths.claudeMd, join(dir, "AGENTS.md"));
  assert.ok(readFileSync(join(dir, "AGENTS.md"), "utf-8").startsWith(BEGIN));
  assert.equal(existsSync(join(dir, "CLAUDE.md")), false);
  assert.equal(applyInit({ root: dir, file: codex.instructionsFile }).claudeMd, "unchanged");
  const s = applySkill({ root: dir, loc: locate(), host: codex });
  assert.equal(s.path, join(dir, ".agents", "skills", "vibegraph", "SKILL.md"));
  assert.match(readFileSync(s.path, "utf-8"), /^---\nname: vibegraph\ndescription: /, "the frontmatter Codex requires");
  assert.equal(applySkill({ root: dir, loc: locate() }).path, join(dir, ".claude", "skills", "vibegraph", "SKILL.md"));
  assert.equal(codex.skillCall("vibegraph"), "$vibegraph");
});

test("the same hook logic under Codex: context is delivered, a new violation blocks, the turn is held", () => {
  const hook = (event, input) => {
    const out = runHook(event, codex.normalize({ cwd: root, ...input }), { absRoot: root, pipeline: {}, cap: codex.inlineCap });
    return codex.reply(event, out);
  };
  const start = hook("session-start", { session_id: "cx", source: "startup" });
  assert.equal(start.json.hookSpecificOutput.hookEventName, "SessionStart");
  const p = hook("prompt", { session_id: "cx", turn_id: "t1", prompt: "add paging to telemetry/ingest.py" });
  const ctx = p.json.hookSpecificOutput.additionalContext;
  assert.match(ctx, /Operators are paged ONLY through alerts\.notify/);
  assert.ok(ctx.length <= codex.inlineCap, `${ctx.length} chars fit Codex's inline limit`);
  assert.ok(Buffer.byteLength(ctx) <= 10000, "and its 2,500-token count (bytes / 4)");

  appendFileSync(join(root, "telemetry/ingest.py"), DIRECT_NOTIFY);
  const r = hook("post-edit", { session_id: "cx", tool_name: "apply_patch", tool_input: { command: patch(["Update", "telemetry/ingest.py"]) } });
  assert.ok(r.block, "blocks");
  assert.match(r.block, /\[c3\] Operators are paged ONLY/);
  assert.match(r.block, /VIOLATED at telemetry\/ingest\.py:module\/page_direct\.fn\/notify\.call/);
  assert.ok(hook("stop", { session_id: "cx", stop_hook_active: false }).block, "the turn may not end on it");

  execFileSync("git", ["checkout", "-q", "--", "telemetry/ingest.py"], { cwd: root });
  // a patch over two files has no single path: checked through the source stamp, like a shell edit
  const fixed = hook("post-edit", { session_id: "cx", tool_name: "apply_patch", tool_input: { command: patch(["Update", "telemetry/ingest.py"], ["Update", "telemetry/alerts.py"]) } });
  assert.equal(fixed?.block, undefined);
  assert.deepEqual(hook("stop", { session_id: "cx" }), { json: {} }, "nothing to say, said as JSON");
});

test("from the command Codex runs: exit 2 on a new violation, a fire recorded as Codex's, and doctor says so", () => {
  const inst = cli(["hook", "install", "--host", "codex", "--target", "posix", root]);
  assert.equal(inst.status, 0, inst.stderr);
  assert.match(inst.stdout, /\.codex\/hooks\.json: hooks installed/);
  assert.match(inst.stdout, /only after you trust it/);
  assert.equal(existsSync(join(root, ".claude", "settings.local.json")), false, "only the host asked for");
  const before = doctorReport(root, { platform: "linux" });
  assert.ok(before.lines.some(([level, l]) => level === "warn" && /^Codex: the hooks have NOT fired/.test(l)));

  cli(["hook", "prompt", "--root", root, "--host", "codex", "--vg-hook"], { session_id: "cy", cwd: root, hook_event_name: "UserPromptSubmit", prompt: "add paging to telemetry/ingest.py" });
  appendFileSync(join(root, "telemetry/ingest.py"), DIRECT_NOTIFY);
  const r = cli(["hook", "post-edit", "--root", root, "--host", "codex", "--vg-hook"],
    { session_id: "cy", cwd: root, hook_event_name: "PostToolUse", tool_name: "apply_patch", tool_input: { command: patch(["Update", "telemetry/ingest.py"]) }, tool_response: {} });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /\[c3\] Operators are paged ONLY/);
  execFileSync("git", ["checkout", "-q", "--", "telemetry/ingest.py"], { cwd: root });

  const after = doctorReport(root, { platform: "linux" });
  assert.ok(after.lines.some(([level, l]) => level === "ok" && /^Codex: last fired: .*post-edit/.test(l)), JSON.stringify(after.lines));
  assert.equal(fireKey(DEFAULT_HOST, "stop"), "stop");
  recordFired(root, "stop", "k"); // a Claude Code fire is kept apart: it does not answer for Codex's hooks
  assert.ok(!doctorReport(root, { platform: "linux" }).lines.some(([, l]) => /^Codex: last fired: .*stop/.test(l)));

  const bad = cli(["hook", "prompt", "--root", root, "--host", "cursor"], {});
  assert.notEqual(bad.status, 0);
  const gone = cli(["hook", "install", "--remove", root], undefined, { VG_PERSON_NO_TTY: "1" });
  assert.equal(gone.status, 0, gone.stderr);
  assert.equal(JSON.parse(readFileSync(join(root, ".codex", "hooks.json"), "utf-8")).hooks, undefined, "removing reaches every host that has a file");
});

test("init picks the hosts itself: run by Codex it writes Codex's files; with --host all, both", () => {
  const dir = mkdtempSync(join(base, "init-"));
  const asCodex = cli(["init", dir, "--hooks"], undefined, { CODEX_THREAD_ID: "0199a213" });
  assert.equal(asCodex.status, 0, asCodex.stderr);
  assert.match(asCodex.stdout, /setting up for: Codex/);
  assert.ok(existsSync(join(dir, "AGENTS.md")) && existsSync(join(dir, ".codex", "hooks.json")));
  assert.equal(existsSync(join(dir, "CLAUDE.md")), false);
  const both = cli(["init", dir, "--host", "all"]);
  assert.equal(both.status, 0, both.stderr);
  assert.ok(existsSync(join(dir, "CLAUDE.md")));
  const plain = mkdtempSync(join(base, "init-plain-"));
  const first = cli(["init", plain]);
  assert.doesNotMatch(first.stdout, /setting up for/, "a project with neither reads as it always did");
  assert.ok(existsSync(join(plain, "CLAUDE.md")) && !existsSync(join(plain, "AGENTS.md")));
});
