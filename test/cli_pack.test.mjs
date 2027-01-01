// M-CRYSTAL.1 — the bundle stands alone. Builds packages/knowledge, packs
// it with npm, unpacks the tarball into a temp dir, and runs `export` from a
// cwd OUTSIDE this checkout against a COPY of examples/fleet-telemetry. Pins:
// the tarball ships the bundle, the five python scripts, the frontends and
// grammars, and none of the repo; the packed CLI writes the same file set
// as the in-repo script and byte-identical contracts; the README's
// provenance names the package version, not a VibeGraph commit.
//
// The unpacked package gets `web-tree-sitter` by symlink from this repo's
// node_modules rather than a network install — the test is about the
// package's own files and paths, not the registry. libcst comes from the
// repo's .pydeps through VIBEGRAPH_PYDEPS, the documented "a directory that
// already holds libcst" knob, for the same reason.
//
//   npm run test:cli-pack
import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPackage, PYTHON_SCRIPTS, APP_PYTHON_SCRIPTS } from "../scripts/cli/build.mjs";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";
// These tests act as a PERSON at the command line; a Claude Code terminal sets CLAUDECODE,
// which makes the CLI refuse a person's steps (scripts/cli/actor.mjs) — so it is cleared here.
actAsPerson();

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PKG = join(ROOT, "packages", "knowledge");
const TASK = "Persist `region` in `telemetry/storage.py` (`insert_readings`) and show it in `gateway/server.ts` (`getFleet`).";

const tmp = mkdtempSync(join(tmpdir(), "vgk-pack-"));
let packed; // { filename, files: [{path}] }
let cli;    // path to the unpacked dist/cli.mjs
let run;    // spawn result of the packed export
const fleet = join(tmp, "fleet");
const installedOut = join(fleet, ".vibegraph", "knowledge");
const devOut = join(tmp, "dev-out");

function walk(dir, base = dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push(relative(base, p).split("\\").join("/"));
  }
  return out.sort();
}

// 2026-09-25 — `view`: the visualisation from the same package. Started from
// the unpacked tarball on a copy of a fixture: it must serve the app, parse
// the project, and take its server down with it when stopped.
test("view: the packed visualisation serves the app on a project, and stops its server when stopped", async () => {
  const { spawn } = await import("node:child_process");
  const proj = join(tmp, "view-proj");
  cpSync(join(ROOT, "test", "fixtures", "polyglot", "shop_demo"), proj, { recursive: true });
  const port = String(4450 + Math.floor(Math.random() * 40));
  const env = { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VIBEGRAPH_KNOWLEDGE_HOME: join(tmp, "home"), PORT: port };
  delete env.PYTHONPATH;
  const child = spawn(process.execPath, [cli, "view", proj, "--port", port], { cwd: tmp, env });
  let out = "";
  child.stdout.on("data", (b) => { out += b; });
  child.stderr.on("data", (b) => { out += b; });
  try {
    const t0 = Date.now();
    while (!/VibeGraph is running/.test(out) && Date.now() - t0 < 120_000) await new Promise((r) => setTimeout(r, 500));
    assert.match(out, /VibeGraph is running/, out.slice(-2000));
    assert.match(out, /source files: .*Python/, "the project was parsed");
    const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
    assert.match(html, /<!DOCTYPE html>/i);
    const js = await fetch(`http://127.0.0.1:${port}/webview.js`);
    assert.equal(js.status, 200, "the web app bundle is served from the package");
  } finally {
    child.kill("SIGTERM");
    await new Promise((r) => child.on("exit", r));
  }
  await new Promise((r) => setTimeout(r, 1000));
  const still = await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);
  assert.equal(still, false, "stopping view stopped its server");
});

before(async () => {
  await buildPackage({ quiet: true });
  const pack = spawnSync("npm", ["pack", "--json", "--pack-destination", tmp], { cwd: PKG, encoding: "utf-8" });
  assert.equal(pack.status, 0, `npm pack failed: ${pack.stderr}`);
  packed = JSON.parse(pack.stdout)[0];
  const untar = spawnSync("tar", ["-xzf", join(tmp, packed.filename), "-C", tmp], { encoding: "utf-8" });
  assert.equal(untar.status, 0, `tar failed: ${untar.stderr}`);
  const pkgDir = join(tmp, "package");
  mkdirSync(join(pkgDir, "node_modules"), { recursive: true });
  symlinkSync(join(ROOT, "node_modules", "web-tree-sitter"), join(pkgDir, "node_modules", "web-tree-sitter"), "dir");
  cli = join(pkgDir, "dist", "cli.mjs");

  cpSync(join(ROOT, "examples", "fleet-telemetry"), fleet, { recursive: true });
  rmSync(installedOut, { recursive: true, force: true });
  const env = { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VIBEGRAPH_KNOWLEDGE_HOME: join(tmp, "home") };
  delete env.VG_PYTHON;
  delete env.PYTHONPATH;
  run = spawnSync(process.execPath, [cli, "export", "fleet", "--task", TASK], { cwd: tmp, encoding: "utf-8", env });
});

test("the tarball ships the bundle, the python scripts, the frontends and grammars, and none of the repo", () => {
  const files = packed.files.map((f) => f.path);
  for (const f of ["dist/cli.mjs", "package.json", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md", "requirements.txt",
    "vendor/scripts/frontends/grammars/tree-sitter-bash.wasm", "vendor/scripts/frontends/grammars/tree-sitter-tsx.wasm",
    "vendor/scripts/frontends/bash/parse_bash.mjs", "vendor/scripts/frontends/rust/parse_rust.mjs",
    "vendor/scripts/frontends/gdscript/parse_gdscript.mjs", "vendor/scripts/frontends/grammars/tree-sitter-gdscript.wasm",
    // M-SQL (2026-11-01): the sixth language, the one reader every host uses, its grammar and the grammars' notices
    "vendor/scripts/frontends/grammars/tree-sitter-sql.wasm", "vendor/scripts/frontends/grammars/NOTICE.md",
    "vendor/scripts/frontends/sql/parse_sql.mjs", "vendor/scripts/frontends/sql/read_sql.mjs", "vendor/scripts/frontends/sql/stamp.mjs"]) {
    assert.ok(files.includes(f), `tarball has ${f}`);
  }
  for (const py of PYTHON_SCRIPTS) assert.ok(files.includes(`vendor/scripts/${py}`), `tarball has ${py}`);
  assert.ok(files.includes("vendor/scripts/py_tracer/sitecustomize.py"), "tarball has the Python run recorder (trace run)");
  // The visualisation: the server and web app bundles, the scripts only the
  // app spawns, the bundled Ollama shim, the generic skills.
  for (const f of ["vendor/dist/server.js", "vendor/dist/webview.js", "vendor/dist/webview.css", "vendor/dist/package.json",
    "vendor/scripts/trace_bash.mjs", "vendor/scripts/vg_ollama_shim.mjs", "vendor/scripts/vg_openai_shim.mjs",
    // the C++ / Rust edit floors and their shared core (2026-09-25)
    "vendor/scripts/frontends/span_rewriter.mjs", "vendor/scripts/frontends/cpp/rewrite_cpp.mjs",
    "vendor/scripts/frontends/rust/rewrite_rust.mjs",
    // the Claude Code skill (init --skill, 2026-09-28)
    "vendor/claude-skill/SKILL.md",
    // the task skills (init --skill, 2026-09-29)
    ...["plan", "debug", "security", "review"].map((t) => `vendor/claude-skills/vibegraph-${t}/SKILL.md`),
    // the VibeGraph pane for Claude Code (init --mod, 2026-10-26)
    ...[".claude-plugin/plugin.json", "hooks/hooks.json", "hooks/register.tsx", "hooks/install.ts", "hooks/go_target.ts", "types/index.d.ts"].map((f) => `vendor/claude-mod/vibegraph-control/${f}`)]) {
    assert.ok(files.includes(f), `tarball has ${f}`);
  }
  for (const py of APP_PYTHON_SCRIPTS) assert.ok(files.includes(`vendor/scripts/${py}`), `tarball has ${py}`);
  assert.ok(files.some((f) => f.startsWith("vendor/dist/fonts/")), "the fonts ship");
  assert.ok(files.some((f) => f.startsWith("vendor/skills/")), "the generic skills ship");
  for (const f of files) {
    assert.ok(!/^(test|examples|reviews|src|scripts|node_modules)\//.test(f), `tarball must not ship ${f}`);
    assert.ok(!f.endsWith(".map"), `no source maps: ${f}`);
  }
  assert.ok(!files.some((f) => f.includes("__pycache__")), "no bytecode caches");
});

test("the packed CLI runs from a cwd outside the checkout and reports what it wrote", () => {
  assert.equal(run.status, 0, `exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`);
  assert.match(run.stdout, /^wrote \d+ files to /);
  assert.match(run.stdout, /thread contracts, 0 skills, 6 stated constraints, plan of \d+ packets/);
  assert.ok(!resolve(tmp).startsWith(ROOT), "the temp cwd is outside the checkout");
  assert.ok(existsSync(join(installedOut, "README.md")));
});

test("the packed export writes the same file set as the in-repo script, with byte-identical contracts", () => {
  const dev = exportKnowledge({ root: fleet, out: devOut, task: TASK, commit: "test" });
  assert.deepEqual(walk(installedOut), walk(devOut));
  assert.equal(walk(installedOut).length, dev.written.length, "the export's own record of what it wrote (README.md included) matches the disk");
  // Prose mode on both sides (the default): the raw JSON forms are behind --with-ir.
  assert.ok(!existsSync(join(installedOut, "stack.json")) && !existsSync(join(installedOut, "ir")), "no raw forms by default");
  for (const f of ["threads/telemetry_alerts.py_evaluate.md", "threads/INDEX.md", "constraints.md", "system_spec.md", "plan.md"]) {
    assert.equal(readFileSync(join(installedOut, f), "utf-8"), readFileSync(join(devOut, f), "utf-8"), `${f} is byte-identical across the packaged and in-repo pipelines`);
  }
});

test("the README's provenance names the package, and says when the project is not a git repository", () => {
  const readme = readFileSync(join(installedOut, "README.md"), "utf-8");
  const version = JSON.parse(readFileSync(join(PKG, "package.json"), "utf-8")).version;
  assert.ok(readme.includes(`by vibegraph ${version};`), "the package version is the provenance");
  assert.ok(!readme.includes("VibeGraph commit"), "not this checkout's commit");
  assert.ok(readme.includes("not a git repository"), "a copied example has no .git, and the README says so rather than inventing a sha");
});

test("--version and --help answer without touching the project", () => {
  const v = spawnSync(process.execPath, [cli, "--version"], { cwd: tmp, encoding: "utf-8" });
  assert.equal(v.status, 0);
  assert.match(v.stdout, /^vibegraph \d+\.\d+\.\d+\n$/);
  const h = spawnSync(process.execPath, [cli, "--help"], { cwd: tmp, encoding: "utf-8" });
  assert.equal(h.status, 0);
  assert.match(h.stdout, /export \[<root>\]/);
  const bad = spawnSync(process.execPath, [cli, "frobnicate"], { cwd: tmp, encoding: "utf-8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /unknown command: frobnicate/);
});

// 2026-09-28 — the hooks and the Claude Code skill, from the PACKAGE: what a
// plain Claude chat installs with `npx vibegraph-knowledge init --hooks
// --skill`. The hook commands written to settings.local.json are then run the
// way Claude Code runs them — a shell, a JSON payload on stdin, and a bare
// PATH (a hook does not get your shell's environment).
test("init --hooks --skill from the package: the installed hook commands run on their own", () => {
  const proj = join(tmp, "hooked");
  cpSync(join(ROOT, "examples", "fleet-telemetry"), proj, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  const git = (...a) => spawnSync("git", a, { cwd: proj });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
  const home = join(tmp, "home");
  const env = { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VIBEGRAPH_KNOWLEDGE_HOME: home };
  delete env.PYTHONPATH; delete env.VG_PYTHON;
  const init = spawnSync(process.execPath, [cli, "init", "--hooks", "--skill", proj], { cwd: tmp, encoding: "utf-8", env });
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, /hooks installed/);
  assert.match(init.stdout, /skill installed/);
  assert.match(init.stdout, /apply from the next Claude Code session, or sooner when Claude Code reloads its settings/, "says when the hooks start to work");

  const skill = readFileSync(join(proj, ".claude", "skills", "vibegraph", "SKILL.md"), "utf-8");
  assert.match(skill, /^---\nname: vibegraph\ndescription: /, "a Claude Code skill: frontmatter with name and description");
  assert.match(skill, /init --hooks/);

  const settings = JSON.parse(readFileSync(join(proj, ".claude", "settings.local.json"), "utf-8"));
  const cmd = (ev) => settings.hooks[ev][0].hooks[0].command;
  assert.ok(cmd("UserPromptSubmit").includes(cli), "the hook re-runs THIS package's CLI");
  assert.match(cmd("UserPromptSubmit"), /VG_PYTHON=/, "the verified Python is pinned");

  // TMPDIR too: a hook clears what killed runs left there, and with none it would be the real one
  const bare = { HOME: env.HOME, PATH: "/usr/bin:/bin", TMPDIR: tmpdir(), VIBEGRAPH_KNOWLEDGE_HOME: home, VG_CACHE_DIR: join(tmp, "hook-cache") };
  const hookRun = (ev, payload) => spawnSync("bash", ["-c", cmd(ev)], { input: JSON.stringify(payload), encoding: "utf-8", env: bare, cwd: proj });
  const left = join(tmpdir(), "vg-lines-AAAAAA");
  mkdirSync(left);
  utimesSync(left, new Date(0), new Date(0));
  const p = hookRun("UserPromptSubmit", { session_id: "pack", prompt: "page on region changes in telemetry/alerts.py" });
  assert.equal(p.status, 0, p.stderr);
  assert.equal(existsSync(left), false, "the hook swept this test's own temporary folder");
  const ctx = JSON.parse(p.stdout).hookSpecificOutput.additionalContext;
  assert.match(ctx, /Thread contract/);
  assert.match(ctx, /Operators are paged ONLY through alerts\.notify/);

  writeFileSync(join(proj, "telemetry", "ingest.py"), readFileSync(join(proj, "telemetry", "ingest.py"), "utf-8")
    + "\n\nfrom telemetry.alerts import notify\n\n\ndef page_direct(e):\n    notify(e)\n");
  const e = hookRun("PostToolUse", { session_id: "pack", tool_name: "Bash", tool_input: { command: "…" } });
  assert.equal(e.status, 2, "a new violation exits 2 — Claude Code shows stderr to Claude");
  assert.match(e.stderr, /\[c3\]/);
});

test("init --skill --user installs the skill for every project and touches no project", () => {
  const home = join(tmp, "user-home");
  mkdirSync(home, { recursive: true });
  const r = spawnSync(process.execPath, [cli, "init", "--skill", "--user"], { cwd: tmp, encoding: "utf-8", env: { ...process.env, HOME: home, USERPROFILE: home } });
  assert.equal(r.status, 0, r.stderr);
  for (const n of ["vibegraph", "vibegraph-plan", "vibegraph-debug", "vibegraph-security", "vibegraph-review"]) {
    assert.ok(existsSync(join(home, ".claude", "skills", n, "SKILL.md")), `${n} installed`);
  }
  assert.ok(!existsSync(join(tmp, "CLAUDE.md")) && !existsSync(join(tmp, ".claude")), "no project was written");
  const rm = spawnSync(process.execPath, [cli, "init", "--remove-skill", "--user"], { cwd: tmp, encoding: "utf-8", env: { ...process.env, HOME: home, USERPROFILE: home } });
  assert.equal(rm.status, 0);
  assert.deepEqual(readdirSync(join(home, ".claude", "skills")), [], "every one of ours taken out");
});

after(() => rmSync(tmp, { recursive: true, force: true }));

// 2026-09-30 — reported from a real install: `plan check` crashed with
// "scripts/parse_cst.py not found" while `plan show` worked. Four commands
// parsed with an EMPTY pipeline, which falls back to the checkout's layout; in
// the repo it exists, in the package it does not — so only the tarball can
// catch it. Each command that parses is run here from the package.
test("from the package: every command that parses the project finds the package's own parsers", () => {
  const proj = join(tmp, "parses");
  cpSync(join(ROOT, "examples", "fleet-telemetry"), proj, { recursive: true, filter: (p) => !p.includes("__pycache__") });
  const env = { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VIBEGRAPH_KNOWLEDGE_HOME: join(tmp, "home"), VG_CACHE_DIR: join(tmp, "parses-cache"), NODE_NO_WARNINGS: "1" };
  delete env.VG_PYTHON; delete env.PYTHONPATH; actAsPerson(env);
  const vgk = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: proj, encoding: "utf-8", env });
  assert.equal(vgk("plan", "init", "Operators are paged on region changes").status, 0);
  for (const args of [["plan", "check"], ["dataflow"], ["direction"]]) {
    const r = vgk(...args);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /parse_cst\.py|not found|ENOENT|Error:/, `${args.join(" ")}: ${r.stderr.slice(0, 400)}`);
    assert.ok(r.status === 0 || (args[0] === "dataflow" && r.status === 1), `${args.join(" ")} exited ${r.status}: ${r.stderr.slice(0, 400)}`);
  }
  assert.match(vgk("plan", "check").stdout, /## Plan vs code/);
});

// 2026-10-30: the YAML and TOML parsers are compiled into the bundle, not
// installed. The unpacked package's node_modules holds web-tree-sitter alone,
// so a data map that reads YAML and TOML there is the proof.
test("from the package: the data map reads YAML and TOML through the bundled parsers, and the notices name them", () => {
  const pkgDir = dirname(dirname(cli));
  assert.deepEqual(readdirSync(join(pkgDir, "node_modules")), ["web-tree-sitter"]);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf-8")).dependencies), ["web-tree-sitter"], "bundled, not a dependency");
  const r = spawnSync(process.execPath, [cli, "data-map", join(ROOT, "test", "fixtures", "data", "records_demo"), "--json"], { cwd: tmp, encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr.slice(0, 400));
  const globs = JSON.parse(r.stdout).collections.map((c) => c.glob);
  for (const g of ["records/events/*", "records/feed.yaml", "records/plans/*"]) assert.ok(globs.includes(g), `${g} in ${globs.join(", ")}`);
  const notices = readFileSync(join(pkgDir, "THIRD_PARTY_NOTICES.md"), "utf-8");
  assert.match(notices, /^## yaml 2\.9\.1$/m);
  assert.match(notices, /^## smol-toml 1\.9\.1$/m);
  assert.match(notices, /Redistributions in binary form/, "BSD-3's own text travels with it");
});

// vg-readme Phase 1, "done means": init, sync and --check from a clean
// install, on a project VibeGraph has never seen (no .vibegraph, no context file).
test("from the package: init --readme, readme sync and --check on a project never seen before", () => {
  const proj = join(tmp, "readme");
  cpSync(join(ROOT, "test", "fixtures", "readme", "readme_demo"), proj, { recursive: true, filter: (p) => !/[\\/](\.vibegraph|CLAUDE\.md)$/.test(p) });
  const env = { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VIBEGRAPH_KNOWLEDGE_HOME: join(tmp, "home"), VG_CACHE_DIR: join(tmp, "readme-cache"), NODE_NO_WARNINGS: "1" };
  delete env.VG_PYTHON; delete env.PYTHONPATH; actAsPerson(env);
  const vgk = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: proj, encoding: "utf-8", env });
  assert.equal(vgk("init", "--readme", "--no-claude-md", ".").status, 0);
  assert.ok(existsSync(join(proj, "AGENTS.md")) && !existsSync(join(proj, "CLAUDE.md")));
  const first = vgk("readme", "sync", ".");
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`.slice(0, 600));
  const top = readFileSync(join(proj, "AGENTS.md"), "utf-8");
  assert.match(top, /### Architecture groups/);
  const nested = readFileSync(join(proj, "services", "billing", "AGENTS.md"), "utf-8");
  assert.match(nested, /`services\/billing\/app\.py` `charge` \(route\/flask\)/);
  assert.match(vgk("readme", "sync", ".").stdout, /already current; nothing written/);
  assert.equal(readFileSync(join(proj, "AGENTS.md"), "utf-8"), top);
  assert.equal(vgk("readme", "sync", ".", "--check").status, 0);
});

// 2026-10-30: a workflow's run scripts are parsed by the vendored bash
// frontend, which reads the YAML through a vendored bundle of ci_scripts.mjs
// (the package installs no `yaml`). An export from the tarball must see them.
test("from the package: a workflow's run scripts are parsed as bash, its thread hops to the project's script", () => {
  const pkgDir = dirname(dirname(cli));
  assert.doesNotMatch(readFileSync(join(pkgDir, "vendor", "scripts", "frontends", "ci_scripts.mjs"), "utf-8"), /from\s+["']yaml["']/, "the vendored reader carries its parser");
  const proj = join(tmp, "workflow");
  cpSync(join(ROOT, "test", "fixtures", "deploy", "workflow_demo"), proj, { recursive: true });
  const env = { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VIBEGRAPH_KNOWLEDGE_HOME: join(tmp, "home"), VG_CACHE_DIR: join(tmp, "workflow-cache"), NODE_NO_WARNINGS: "1" };
  delete env.VG_PYTHON; delete env.PYTHONPATH; actAsPerson(env);
  const r = spawnSync(process.execPath, [cli, "export", "."], { cwd: proj, encoding: "utf-8", env });
  assert.equal(r.status, 0, r.stderr.slice(0, 600));
  const index = readFileSync(join(proj, ".vibegraph", "knowledge", "threads", "INDEX.md"), "utf-8");
  assert.match(index, /\.github\/workflows\/release\.yml/, "the workflow is a thread");
  assert.match(readFileSync(join(proj, ".vibegraph", "knowledge", "flows.md"), "utf-8"), /scripts\/release\.sh/, "its run step hops to the script");
});

test("packed work protocol supports stdin and agrees with export on packet identity, order, dependencies and rules", () => {
  const invoke = (args, data) => spawnSync(process.execPath, [cli, "work", ...args], {
    cwd: tmp, encoding: "utf8", input: JSON.stringify(data),
    env: { ...process.env, VIBEGRAPH_PYDEPS: join(ROOT, ".pydeps"), VG_CACHE_DIR: join(tmp, "work-cache") },
  });
  const probe = invoke(["capabilities"], null);
  assert.deepEqual(JSON.parse(probe.stdout).actions, ["analyse", "schedule", "roadmap", "verify"]);
  const result = invoke(["analyse", "--root", "fleet", "--task", "-"], { version: "1", task: TASK });
  assert.equal(result.status, 0, result.stderr);
  const response = JSON.parse(result.stdout);
  const expected = JSON.parse(readFileSync(join(installedOut, "plan.json"), "utf8"));
  const shape = (p) => [p.id, p.entryPointId, p.boundaries, p.routedConstraints, p.skill, p.acceptance.invariants];
  assert.ok(response.packets.length > 0);
  assert.deepEqual(response.packets.map(shape), expected.packets.map(shape));
  const invalid = invoke(["schedule", "--input", "-"], { version: "1", workers: [] });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /workers/);
});
