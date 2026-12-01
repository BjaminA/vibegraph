// `init --mod` (2026-10-26): the VibeGraph pane for Claude Code
// (scripts/cli/claude-mod/vibegraph-control/, vendored to vendor/claude-mod/).
// Claude Code loads a plugin folder it finds under a project's
// .claude/skills/<name>/; this copies the mod there and writes its
// hooks/install.ts: the command lines this machine runs, so the pane reaches
// THIS node and CLI (through wsl.exe when Claude Code runs on Windows and the
// project lives in WSL, built by the same windowsArgv the hooks use). The
// folder ignores itself in git: it names paths on one machine.
//
// Removing it is a person's step (actor.mjs): taking the pane out also takes
// out its guard on person-only steps.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { resolvePython } from "./pyenv.mjs";
import { hookEnv, pinnedFromSettings, windowsArgv } from "./init.mjs";
import { COMMAND, PACKAGE_NAME } from "./paths.mjs";

export const MOD_NAME = "vibegraph-control";

export function modSource(loc) {
  return loc.mode === "installed"
    ? join(loc.packageRoot, "vendor", "claude-mod", MOD_NAME)
    : join(loc.repoRoot, "scripts", "cli", "claude-mod", MOD_NAME);
}

/** The Python a hook or the pane runs with, verified now and pinned by path
 *  (the hooks once found a system Python that could not load libcst). */
export function pinnedEnv(loc, absRoot, log = (m) => process.stderr.write(`  ${m}\n`)) {
  const py = resolvePython(loc, { log });
  const exe = spawnSync(py.bin, ["-c", "import sys; print(sys.executable)"], { encoding: "utf-8" }).stdout.trim() || py.bin;
  // `how` is "as installed", "VIBEGRAPH_PYDEPS=<dir>" or the directory itself.
  const deps = py.how === "as installed" ? null
    : py.how.startsWith("VIBEGRAPH_PYDEPS=") ? py.how.slice("VIBEGRAPH_PYDEPS=".length) : py.how;
  // RC7: and every path variable set now or pinned before (init.mjs hookEnv)
  return hookEnv({ VG_PYTHON: exe, ...(deps ? { VIBEGRAPH_PYDEPS: deps } : {}) }, process.env, pinnedFromSettings(absRoot));
}

const PANE_MARK = { VG_DECISION_VIA: "pane" };
const MARKS = ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"];

/** What the pane runs: a read, and a decision (Claude's marks removed, the pane's marker set). */
export function modCommands({ root, windows = false, env = {}, version = null, argv = process.argv, execPath = process.execPath, execArgv = process.execArgv, distro = process.env.WSL_DISTRO_NAME }) {
  if (windows) {
    const base = { argv, execPath, execArgv, distro, shell: false, cd: root };
    return {
      read: windowsArgv({ ...base, env }),
      decide: windowsArgv({ ...base, env: { ...env, ...PANE_MARK }, unset: MARKS }),
      env: {}, decideEnv: {}, cwd: null,
    };
  }
  const script = String(argv[1] ?? "");
  const head = /[\\/]_npx[\\/]/.test(script) ? ["npx", "--yes", `${PACKAGE_NAME}@${version ?? "latest"}`] : [execPath, ...execArgv, script];
  return { read: head, decide: head, env: { ...env }, decideEnv: { ...env, ...PANE_MARK, ...Object.fromEntries(MARKS.map((m) => [m, ""])) }, cwd: root };
}

function filesUnder(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      const full = join(d, e);
      if (statSync(full).isDirectory()) { if (e !== "types" || relative(dir, d) !== ".claude-plugin") walk(full); }
      else if (!/\.test\.tsx?$/.test(e)) out.push(relative(dir, full).split("\\").join("/"));
    }
  };
  walk(dir);
  return out.sort();
}

/** The installed folder's files, as text: the source with install.ts written for this machine. */
export function modFiles({ loc, install }) {
  const src = modSource(loc);
  const files = {};
  for (const rel of filesUnder(src)) {
    let text = readFileSync(join(src, rel), "utf-8");
    if (rel === "hooks/install.ts") {
      text = text.replace(/^\/\/ The command lines[\s\S]*?placeholder that runs nothing\.\n/, `// The command lines the pane runs, for this machine and project: written by\n// \`${COMMAND} init --mod\` (${install.version}). Run it again to refresh them; do not edit.\n`)
        .replace(/^export const INSTALL: Install = .*$/m, `export const INSTALL: Install = ${JSON.stringify(install, null, 2)}`);
    }
    if (rel === ".claude-plugin/plugin.json") {
      const j = JSON.parse(text);
      text = JSON.stringify({ ...j, version: install.version }, null, 2) + "\n";
    }
    files[rel] = text;
  }
  files[".gitignore"] = "# written by vibegraph-knowledge init --mod: it names paths on this machine\n*\n";
  return files;
}

/** @returns {{ path: string, state: "installed"|"updated"|"unchanged"|"removed"|"absent" }} */
export function applyMod({ root, loc, user = false, remove = false, home = homedir(), install = null }) {
  const dir = join(user ? join(home, ".claude") : join(root, ".claude"), "skills", MOD_NAME);
  const manifest = join(dir, ".claude-plugin", "plugin.json");
  if (remove) {
    if (!existsSync(manifest)) return { path: dir, state: "absent" };
    rmSync(dir, { recursive: true, force: true });
    return { path: dir, state: "removed" };
  }
  const files = modFiles({ loc, install });
  const had = existsSync(manifest);
  const same = had && Object.entries(files).every(([rel, text]) => { try { return readFileSync(join(dir, rel), "utf-8") === text; } catch { return false; } });
  if (same) return { path: dir, state: "unchanged" };
  if (had) rmSync(dir, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return { path: dir, state: had ? "updated" : "installed" };
}

/** The installed pane that differs from what this version installs, or null. */
export function outdatedMod({ root, loc }) {
  const path = join(root, ".claude", "skills", MOD_NAME);
  if (!existsSync(join(path, ".claude-plugin", "plugin.json"))) return null;
  const src = modSource(loc);
  for (const rel of filesUnder(src)) {
    if (rel === "hooks/install.ts" || rel === ".claude-plugin/plugin.json") continue;
    let a = null;
    try { a = readFileSync(join(path, rel), "utf-8"); } catch { /* missing */ }
    if (a !== readFileSync(join(src, rel), "utf-8")) return { path, file: rel };
  }
  return null;
}

/** `init [<root>] --mod [--windows] | --remove-mod`. */
export function runInitMod({ loc, absRoot, windows = false, user = false, remove = false, version = null }) {
  if (user && windows) return { exitCode: 2, text: "refused: --user with --windows would write the Linux home's .claude, which a Claude Code on Windows never reads. Install the pane in the project (drop --user): that folder is the same from both sides.\n" };
  let install = null;
  if (!remove) {
    try {
      const env = pinnedEnv(loc, absRoot);
      install = { version: version ?? "0.0.0", root: absRoot, ...modCommands({ root: absRoot, windows, env, version }) };
    } catch (e) { return { exitCode: 2, text: `${e.message}\n` }; }
  }
  const r = applyMod({ root: absRoot, loc, user, remove, install });
  const lines = [`${r.path}: pane ${r.state}`];
  if (r.state === "installed" || r.state === "updated") {
    lines.push(`In Claude Code${windows ? " on Windows" : ""}, in this project: /vibegraph-control opens the VibeGraph pane beside the chat. It loads with the next session (or /reload-plugins). Claude proposes; only you can press Agree or Reject there, and the pane refuses a tool call that would take a person's step.`);
    lines.push("Claude Code's plugin API for panes is early access: a Claude Code update can change it (`claude plugin validate` on the folder says what it reads).");
  }
  return { exitCode: 0, text: `${lines.join("\n")}\n` };
}
