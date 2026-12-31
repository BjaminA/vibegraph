// HOW TO RUN A REACHED TEST (2026-12-07). `affected` names the tests a change
// reaches; a caller that wants to run them needs a command per test, with the
// project's own runner, and no shell. This derives one from the project's
// files and the runners' documented defaults, in this order:
//
//   1. a package.json script that names the test file (by path or a shell
//      glob) and is a test script (its name says test, or it runs a runner);
//      the one naming the fewest test files wins: `npm run <script>`, or the
//      package manager the project names (packageManager, else its lockfile);
//   2. JS/TS: the vitest or jest config of the file's package, when its
//      globs (test_runners.ts, the coverage ledger's reading) take the file;
//   3. JS: `node --test <file>` when the file imports node:test;
//   4. Python: pytest down to the function when the project uses pytest (a
//      config, a dependency, a conftest.py or an import), else unittest down
//      to Class.method (a module-level `def test_*` is pytest's alone);
//   5. Rust: `cargo test` from the crate's folder, `--test <name>` for an
//      integration test, the function's name as the filter.
//   6. Godot, which has no test runner of its own: a Python script of the
//      project that takes `--only` and names the test's folder.
//
// Anything else is `run: null` with the reason: a config built at run time, a
// gtest binary the build makes, a TypeScript file node runs only with flags
// nobody named. A command is never guessed. Nothing is run here.

import * as fs from "fs";
import * as path from "path";
import { packageRunners } from "./test_runners.ts";
import { languageForPath } from "../shared/languages.ts";

export interface RunCommand { argv: string[]; cwd: string; from: string }
export interface TestRun { run: RunCommand | null; runReason?: string }
export interface CommandGroup extends RunCommand { tests: string[] }

interface EntryLike { id: string; kind?: string; file?: string | null; irNodeId?: string | null; framework?: string | null; label?: string | null }
interface TestLike { entryPointId: string; file: string | null }
type IrLike = { nodes?: ReadonlyArray<{ type?: string; module?: string | null; names?: ReadonlyArray<string> | null }> };

const langOf = (file: string) => languageForPath(file)?.id ?? null; // the frontend that read it
const JS_EXT = /\.(m|c)?(j|t)sx?$/; // a .js file the registry defers is still a file a JS runner runs
const RUNNER_WORD = /(^|\s)--test(\s|=|$)|\b(vitest|jest|mocha|ava|tap|pytest|unittest)\b|\bplaywright\s+test\b|\bcargo\s+test\b|\bgo\s+test\b/;
const TEST_NAME = /(^|[:._-])(tests?|specs?|e2e)([:._-]|$)/i;
const PYTHON = "python3";

const dirOf = (rel: string) => { const d = path.posix.dirname(rel); return d === "." ? "" : d; };
const within = (dir: string, rel: string) => (dir ? rel.slice(dir.length + 1) : rel);
const cwdOf = (dir: string) => dir || ".";

/** Every folder from the file's own up to the root, nearest first ("" = root). */
function upward(rel: string): string[] {
  const out: string[] = [];
  let d = dirOf(rel);
  for (;;) { out.push(d); if (!d) return out; d = dirOf(d); }
}

/** A command line's words, quotes taken off; operators (`&&`, `|`, `;`) are words too. */
export function commandWords(cmd: string): string[] {
  const out: string[] = [];
  let cur = "", q: string | null = null, any = false;
  for (const ch of cmd) {
    if (q) { if (ch === q) q = null; else cur += ch; continue; }
    if (ch === "'" || ch === '"') { q = ch; any = true; continue; }
    if (/\s/.test(ch)) { if (cur || any) out.push(cur); cur = ""; any = false; continue; }
    cur += ch;
  }
  if (cur || any) out.push(cur);
  return out;
}

/** A word as a path relative to the script's folder: `./x` and `$PWD/x` are `x`. */
const asPath = (w: string) => w.replace(/^(\$\{?PWD\}?\/|\.\/)/, "");

/** A shell glob as sh expands it (no globstar: `**` is `*`), as a RegExp. */
function shGlob(word: string): RegExp {
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (ch === "*") { out += "[^/]*"; while (word[i + 1] === "*") i++; continue; }
    if (ch === "?") { out += "[^/]"; continue; }
    if (ch === "[") { const j = word.indexOf("]", i); if (j > i) { out += word.slice(i, j + 1).replace(/^\[!/, "[^"); i = j; continue; } }
    out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** Which of `files` (relative to the script's folder) a script's words name. */
function named(words: string[], files: string[]): Set<string> {
  const hit = new Set<string>();
  for (const raw of words) {
    const w = asPath(raw);
    if (!w || w.startsWith("-") || w.includes("=")) continue;
    if (/[*?[]/.test(w)) { const re = shGlob(w); for (const f of files) if (re.test(f)) hit.add(f); }
    else if (files.includes(w)) hit.add(w);
  }
  return hit;
}

export function testCommands(root: string, tests: ReadonlyArray<TestLike>, entryPoints: ReadonlyArray<EntryLike>, files: Readonly<Record<string, IrLike>>): { runs: Map<string, TestRun>; commands: CommandGroup[] } {
  const cache = new Map<string, any>();
  const readText = (rel: string): string | null => {
    if (!cache.has(`t:${rel}`)) { let t: string | null = null; try { t = fs.readFileSync(path.join(root, rel), "utf-8"); } catch { /* absent */ } cache.set(`t:${rel}`, t); }
    return cache.get(`t:${rel}`);
  };
  const readJson = (rel: string): any => {
    if (!cache.has(`j:${rel}`)) { let j: any = null; const t = readText(rel); if (t) try { j = JSON.parse(t); } catch { /* not JSON */ } cache.set(`j:${rel}`, j); }
    return cache.get(`j:${rel}`);
  };
  const there = (rel: string) => readText(rel) !== null;
  const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);

  const byId = new Map(entryPoints.map((e) => [e.id, e]));
  const testFiles = [...new Set(entryPoints.filter((e) => e.kind === "test" && e.file).map((e) => e.file!))];

  // ── 1. package.json scripts ───────────────────────────────────────────
  function packageManager(dir: string): string {
    for (const d of upward(join(dir, "x"))) {
      const pm = readJson(join(d, "package.json"))?.packageManager;
      if (typeof pm === "string" && /^(npm|pnpm|yarn|bun)@/.test(pm)) return pm.split("@")[0];
      if (there(join(d, "pnpm-lock.yaml"))) return "pnpm";
      if (there(join(d, "yarn.lock"))) return "yarn";
      if (there(join(d, "bun.lockb")) || there(join(d, "bun.lock"))) return "bun";
      if (there(join(d, "package-lock.json"))) return "npm";
    }
    return "npm";
  }
  function byScript(file: string): RunCommand | null {
    for (const dir of upward(file)) {
      const pkg = readJson(join(dir, "package.json"));
      const scripts = pkg?.scripts;
      if (!scripts || typeof scripts !== "object") continue;
      const own = within(dir, file);
      const ownTests = testFiles.filter((f) => !dir || f.startsWith(`${dir}/`)).map((f) => within(dir, f));
      let best: { name: string; count: number } | null = null;
      for (const [name, cmd] of Object.entries(scripts)) {
        if (typeof cmd !== "string" || !(TEST_NAME.test(name) || RUNNER_WORD.test(cmd))) continue;
        const hit = named(commandWords(cmd), ownTests.includes(own) ? ownTests : [...ownTests, own]);
        if (!hit.has(own)) continue;
        if (!best || hit.size < best.count || (hit.size === best.count && name.length < best.name.length)) best = { name, count: hit.size };
      }
      if (best) return { argv: [packageManager(dir), "run", best.name], cwd: cwdOf(dir), from: `${join(dir, "package.json")} script "${best.name}"` };
    }
    return null;
  }

  // ── 2–3. JS/TS runners ────────────────────────────────────────────────
  function byJsRunner(file: string, entry: EntryLike | undefined): TestRun {
    const dir = upward(file).find((d) => readJson(join(d, "package.json")));
    const pkgDir = dir ?? "";
    const own = within(pkgDir, file);
    const reasons: string[] = [];
    if (dir !== undefined) {
      for (const r of packageRunners(path.join(root, pkgDir), readJson(join(pkgDir, "package.json")))) {
        const cfg = r.config ? join(pkgDir, r.config) : null;
        if (r.computed) { reasons.push(`${r.runner}'s config${cfg ? ` (${cfg})` : ""}: ${r.computed}, so which files it runs is not known`); continue; }
        if (!r.include.some((re) => re.test(own)) || r.exclude(own)) { reasons.push(`${r.runner}'s ${cfg ? `globs in ${cfg}` : "default globs"} do not take this file`); continue; }
        const argv = r.runner === "vitest" ? ["npx", "--no", "vitest", "run", own] : ["npx", "--no", "jest", "--runTestsByPath", own];
        return { run: { argv, cwd: cwdOf(pkgDir), from: `${r.runner} (${cfg ?? "its defaults"})` } };
      }
    }
    if (entry?.framework === "test") {
      if (/\.(m|c)?js$/.test(file)) return { run: { argv: ["node", "--test", own], cwd: cwdOf(pkgDir), from: "node --test (the file imports node:test)" } };
      reasons.push("it imports node:test, but node runs a TypeScript file only with flags (type stripping or a loader) no script here names");
    }
    if (!reasons.length) reasons.push(`it imports no runner this reads${entry?.framework ? ` (${entry.framework} is run by no script or config here)` : ""}`);
    return { run: null, runReason: `no package.json script names this file; ${reasons.join("; ")}` };
  }

  // ── 4. Python ─────────────────────────────────────────────────────────
  let pytestSign: string | null | undefined;
  function pytestEvidence(): string | null {
    if (pytestSign !== undefined) return pytestSign;
    pytestSign = null;
    const configs: Array<[string, RegExp | null]> = [["pytest.ini", null], ["pyproject.toml", /^\s*\[tool\.pytest/m], ["setup.cfg", /^\s*\[tool:pytest\]/m], ["tox.ini", /^\s*\[pytest\]/m]];
    const dirs = [...new Set(testFiles.filter((f) => langOf(f) === "python").flatMap(upward))];
    for (const d of dirs) for (const [name, re] of configs) {
      const t = readText(join(d, name));
      if (t !== null && (!re || re.test(t))) return (pytestSign = join(d, name));
    }
    const conftest = Object.keys(files).find((f) => f === "conftest.py" || f.endsWith("/conftest.py"));
    if (conftest) return (pytestSign = conftest);
    for (const d of dirs) for (const name of ["pyproject.toml", "setup.cfg", "setup.py", "Pipfile", "requirements.txt", "requirements-dev.txt", "requirements_dev.txt", "requirements-test.txt", "dev-requirements.txt", "test-requirements.txt"]) {
      if (/(^|[\s"'[,=])pytest([\s"',\]<>=!~;-]|$)/m.test(readText(join(d, name)) ?? "")) return (pytestSign = `${join(d, name)} (a dependency)`);
    }
    for (const [f, ir] of Object.entries(files)) {
      if (langOf(f) !== "python") continue;
      for (const n of ir.nodes ?? []) {
        const mods = n.type === "import_from" ? [n.module ?? ""] : n.type === "import" ? (n.names ?? []).map((x) => x.split(/\s/)[0]) : [];
        if (mods.some((m) => m === "pytest" || m.startsWith("pytest."))) return (pytestSign = `${f} (imports pytest)`);
      }
    }
    return pytestSign;
  }
  function byPython(file: string, entry: EntryLike | undefined): TestRun {
    const segs = (entry?.irNodeId ?? "").split("/");
    const cls = [...segs].reverse().find((s) => s.endsWith(".class"))?.slice(0, -6) ?? null;
    const fn = entry?.label ?? segs.at(-1)?.replace(/\.fn$/, "") ?? "";
    if (!fn) return { run: null, runReason: "the test's function name is not in the IR" };
    const sign = pytestEvidence();
    if (sign) {
      const cfgDir = upward(file).find((d) => ["pytest.ini", "pyproject.toml", "setup.cfg", "tox.ini"].some((n) => there(join(d, n)))) ?? "";
      const id = `${within(cfgDir, file)}::${cls ? `${cls}::` : ""}${fn}`;
      return { run: { argv: [PYTHON, "-m", "pytest", id], cwd: cwdOf(cfgDir), from: `pytest (${sign})` } };
    }
    if (!cls || entry?.framework !== "unittest") {
      return { run: null, runReason: `${cls ? `class ${cls} is not a unittest.TestCase` : "a module-level test function"} is run by pytest, and this project shows no sign of pytest (no config, dependency, conftest.py or import)` };
    }
    const mod = file.replace(/\.py$/, "").split("/");
    if (!mod.every((s) => /^[A-Za-z_]\w*$/.test(s))) return { run: null, runReason: `unittest imports a test by its module name, and ${file} is not one (a folder or file name is not an identifier)` };
    return { run: { argv: [PYTHON, "-m", "unittest", `${mod.join(".")}.${cls}.${fn}`], cwd: ".", from: "unittest (the project shows no sign of pytest)" } };
  }

  // ── 5. Rust ───────────────────────────────────────────────────────────
  function byCargo(file: string, entry: EntryLike | undefined): TestRun {
    const crate = upward(file).find((d) => there(join(d, "Cargo.toml")));
    if (crate === undefined) return { run: null, runReason: "no Cargo.toml above this file" };
    const fn = entry?.label ?? "";
    const own = within(crate, file);
    const target = /^tests\/([^/]+)\.rs$/.exec(own)?.[1] ?? /^tests\/([^/]+)\/main\.rs$/.exec(own)?.[1];
    const argv = target ? ["cargo", "test", "--test", target, fn] : ["cargo", "test", fn];
    return { run: { argv, cwd: cwdOf(crate), from: `cargo test (${join(crate, "Cargo.toml")}; the name is a filter, so a test whose path contains it runs too)` } };
  }

  // ── 6. Godot ──────────────────────────────────────────────────────────
  // The script's own source is the evidence: an option spelled `--only`, and the
  // test's folder, whole (`tests/unit`) or as path parts (`"tests" / "unit"`).
  function byGodotScript(file: string): TestRun {
    const parts = dirOf(file).split("/").filter(Boolean);
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const folder = new RegExp(`(?<![\\w/])${parts.map(esc).join("/")}(?![\\w])|${parts.map((p) => `["']${esc(p)}["']`).join("\\s*[/,]\\s*")}`);
    const takes = Object.keys(files).filter((f) => {
      const text = langOf(f) === "python" ? readText(f) : null;
      return !!text && /add_argument\(\s*["']--only["']/.test(text) && folder.test(text);
    }).sort();
    if (takes.length !== 1) return { run: null, runReason: takes.length ? `${takes.length} scripts take --only and name ${parts.join("/")}: ${takes.join(", ")}` : `Godot has no test runner of its own, and no Python script here takes --only and names ${parts.join("/")}` };
    const stem = path.posix.basename(file).replace(/\.[^.]+$/, "");
    return { run: { argv: [PYTHON, takes[0], "--only", stem], cwd: ".", from: `${takes[0]} takes --only and names ${parts.join("/")}; a test whose name contains ${stem} may run too` } };
  }

  const runs = new Map<string, TestRun>();
  for (const t of tests) {
    const entry = byId.get(t.entryPointId);
    const file = t.file ?? entry?.file ?? null;
    let r: TestRun;
    if (!file) r = { run: null, runReason: "the test has no file" };
    else {
      const script = byScript(file);
      if (script) r = { run: script };
      else if (JS_EXT.test(file)) r = byJsRunner(file, entry);
      else if (langOf(file) === "python") r = byPython(file, entry);
      else if (langOf(file) === "rust") r = byCargo(file, entry);
      else if (langOf(file) === "gdscript") r = byGodotScript(file);
      else if (entry?.framework === "gtest") r = { run: null, runReason: "a gtest test runs from a binary the project's build makes, and VibeGraph does not read the build" };
      else r = { run: null, runReason: `no package.json script names this file, and no runner rule covers a ${path.posix.extname(file) || "file with no extension"}` };
    }
    runs.set(t.entryPointId, r);
  }

  const groups = new Map<string, CommandGroup>();
  for (const t of tests) {
    const run = runs.get(t.entryPointId)?.run;
    if (!run) continue;
    const key = `${run.cwd}\u0000${run.argv.join("\u0000")}`;
    const g = groups.get(key) ?? { ...run, tests: [] };
    g.tests.push(t.entryPointId);
    groups.set(key, g);
  }
  return { runs, commands: [...groups.values()] };
}

/** A command as one line a person can read (and paste into a POSIX shell). */
export function commandLine(c: { argv: ReadonlyArray<string>; cwd: string }): string {
  const q = (a: string) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`);
  const line = c.argv.map(q).join(" ");
  return c.cwd === "." ? line : `(cd ${q(c.cwd)} && ${line})`;
}
