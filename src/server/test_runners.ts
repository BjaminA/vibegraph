// WHAT A TEST RUNNER RUNS THAT VIBEGRAPH DOES NOT READ (2026-10-23, from a
// field review: vitest picked up compiled tests under build/, and VibeGraph's
// discovery listed only the src/ ones). The walk skips compiled output and
// defers a `.js` nothing names; a runner's own globs may still reach them, so
// the runner runs tests that "Tested by" never counts.
//
// The runners are vitest and jest, found per package (`package.json` names
// one, or its config file is there). Their globs are read from the config's
// LITERAL lists (`test.include` / `test.exclude`, `testMatch` /
// `testPathIgnorePatterns` / `testRegex`), else the runner's documented
// defaults; a list the config computes is said, never guessed. Only the files
// the walk did not read are tested against them: a skipped folder (walked
// again here, capped) and the deferred files.

import * as fs from "fs";
import * as path from "path";
import type { RunnerReach } from "../shared/coverage_ledger.ts";

// Documented defaults (vitest configDefaults; jest's testMatch / testPathIgnorePatterns).
const VITEST_INCLUDE = ["**/*.{test,spec}.?(c|m)[jt]s?(x)"];
const VITEST_EXCLUDE = ["**/node_modules/**", "**/dist/**", "**/cypress/**", "**/.{idea,git,cache,output,temp}/**", "**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build,eslint,prettier}.config.*"];
const JEST_MATCH = ["**/__tests__/**/*.?([mc])[jt]s?(x)", "**/?(*.)+(spec|test).?([mc])[jt]s?(x)"];
const JEST_IGNORE = ["/node_modules/"];
const WALK_CAP = 20000;

/** Split at `sep` outside brackets of any kind. */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if ("({[".includes(ch)) depth++;
    else if (")}]".includes(ch)) depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  return [...out, cur];
}

function closing(s: string, at: number): number {
  const open = s[at], close = open === "(" ? ")" : open === "{" ? "}" : "]";
  let depth = 0;
  for (let j = at; j < s.length; j++) { if (s[j] === open) depth++; else if (s[j] === close && --depth === 0) return j; }
  return -1;
}

/** A runner glob (picomatch syntax: `**`, `*`, `?`, `{a,b}`, `[jt]`, `?(x)` `+(x)` `*(x)` `@(x)` `!(x)`) as a RegExp. */
export function runnerGlobRegExp(glob: string): RegExp {
  const conv = (g: string): string => {
    let out = "";
    for (let i = 0; i < g.length; i++) {
      const ch = g[i];
      if ("?*+@!".includes(ch) && g[i + 1] === "(") {
        const j = closing(g, i + 1);
        if (j > 0) {
          const inner = splitTop(g.slice(i + 2, j), "|").map(conv).join("|");
          out += ch === "?" ? `(?:${inner})?` : ch === "*" ? `(?:${inner})*` : ch === "+" ? `(?:${inner})+` : ch === "@" ? `(?:${inner})` : `(?!(?:${inner}))[^/]*`;
          i = j; continue;
        }
      }
      if (ch === "*" && g[i + 1] === "*") { if (g[i + 2] === "/") { out += "(?:.*/)?"; i += 2; } else { out += ".*"; i += 1; } continue; }
      if (ch === "*") { out += "[^/]*"; continue; }
      if (ch === "?") { out += "[^/]"; continue; }
      if (ch === "{") { const j = closing(g, i); if (j > 0) { out += `(?:${splitTop(g.slice(i + 1, j), ",").map(conv).join("|")})`; i = j; continue; } }
      if (ch === "[") { const j = g.indexOf("]", i); if (j > i) { out += g.slice(i, j + 1).replace(/^\[!/, "[^"); i = j; continue; } }
      out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
    return out;
  };
  return new RegExp(`^${conv(glob.replace(/^\.\//, ""))}$`);
}

/** The text with comments removed, strings kept. */
function stripComments(t: string): string {
  let out = "", q: string | null = null;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { out += ch; if (ch === "\\") { out += t[++i] ?? ""; } else if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"' || ch === "`") { q = ch; out += ch; continue; }
    if (ch === "/" && t[i + 1] === "/") { while (i < t.length && t[i] !== "\n") i++; out += "\n"; continue; }
    if (ch === "/" && t[i + 1] === "*") { i = t.indexOf("*/", i + 2); if (i < 0) break; i++; continue; }
    out += ch;
  }
  return out;
}

type Listed = { list: string[]; defaults: boolean } | { computed: string } | null;

/** Where `key`'s value starts in an object BODY, at the body's own depth (a
 *  nested `coverage: { include }` is not `include`), or -1. */
function valueAt(body: string, key: string): number {
  let depth = 0, q: string | null = null;
  const keyRe = new RegExp(`^["']?${key}["']?\\s*:\\s*`);
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (q) { if (ch === "\\") i++; else if (ch === q) q = null; continue; }
    if (depth === 0 && (i === 0 || /[\s,{]/.test(body[i - 1]))) {
      const m = keyRe.exec(body.slice(i, i + key.length + 40));
      if (m) return i + m[0].length;
    }
    if (ch === "'" || ch === '"' || ch === "`") q = ch;
    else if ("({[".includes(ch)) depth++;
    else if (")}]".includes(ch)) depth--;
  }
  return -1;
}

/** The body of the object `key` holds in `body`, or null. */
function objectAt(body: string, key: string): string | null {
  const at = valueAt(body, key);
  if (at < 0 || body[at] !== "{") return null;
  const end = closing(body, at);
  return end > 0 ? body.slice(at + 1, end) : null;
}

/** The config's own object: `export default {…}` / `defineConfig({…})` /
 *  `module.exports = {…}` / `const config = {…}` / a JSON file; null when the
 *  config is a function or built at run time. */
function configObject(text: string): string | null {
  const m = /module\.exports\s*=\s*(?:defineConfig\s*\(\s*)?\{|export\s+default\s+(?:defineConfig\s*\(\s*)?\{|^\s*\{|(?:const|let|var)\s+\w+\s*(?::[^=]+)?=\s*(?:defineConfig\s*\(\s*)?\{/.exec(text);
  if (!m) return null;
  const at = m.index + m[0].length - 1;
  const end = closing(text, at);
  return end > 0 ? text.slice(at + 1, end) : null;
}

/** The value of `key` in `body` at its own depth: a literal string list (a spread of the runner's defaults allowed), a string, or computed. */
function listAt(body: string, key: string, defaultsSpread: RegExp): Listed {
  const at = valueAt(body, key);
  if (at < 0) return null;
  const str = /^(["'`])((?:\\.|(?!\1).)*)\1/.exec(body.slice(at));
  if (str && str[1] !== "`") return { list: [str[2]], defaults: false };
  if (body[at] !== "[") return { computed: `${key} is computed` };
  const end = closing(body, at);
  if (end < 0) return { computed: `${key} is computed` };
  const list: string[] = [];
  let defaults = false;
  for (const raw of splitTop(body.slice(at + 1, end), ",")) {
    const e = raw.trim();
    if (!e) continue;
    const s = /^(["'])((?:\\.|(?!\1).)*)\1$/.exec(e);
    if (s) list.push(s[2].replace(/\\(.)/g, "$1"));
    else if (defaultsSpread.test(e)) defaults = true;
    else return { computed: `${key} holds ${e.slice(0, 40)}` };
  }
  return { list, defaults };
}

const read = (p: string) => { try { return fs.readFileSync(p, "utf-8"); } catch { return null; } };
const firstThere = (dir: string, names: string[]) => names.find((n) => fs.existsSync(path.join(dir, n))) ?? null;
const CONFIG_EXTS = ["ts", "mts", "cts", "js", "mjs", "cjs"];

export interface Runner { runner: RunnerReach["runner"]; config: string | null; include: RegExp[]; exclude: (rel: string) => boolean; computed?: string }

function vitestOf(dir: string, deps: Record<string, unknown>): Runner | null {
  const cfg = firstThere(dir, CONFIG_EXTS.map((e) => `vitest.config.${e}`)) ?? firstThere(dir, CONFIG_EXTS.map((e) => `vite.config.${e}`));
  const text = cfg ? stripComments(read(path.join(dir, cfg)) ?? "") : "";
  const obj = text ? configObject(text) : null;
  const block = obj ? objectAt(obj, "test") : null;
  if (!deps.vitest && !(cfg && (cfg.startsWith("vitest.") || block))) return null;
  if (cfg?.startsWith("vitest.") && !obj) return { runner: "vitest", config: cfg, include: [], exclude: () => true, computed: "the config is built at run time" };
  const workspace = firstThere(dir, CONFIG_EXTS.map((e) => `vitest.workspace.${e}`));
  if (workspace || (block && (valueAt(block, "projects") >= 0 || valueAt(block, "workspace") >= 0))) {
    return { runner: "vitest", config: workspace ?? cfg, include: [], exclude: () => true, computed: "it runs a workspace of projects, each with its own globs" };
  }
  const spread = /^\.\.\.\s*(configDefaults\.(include|exclude)|defaultInclude|defaultExclude)$/;
  const inc = block ? listAt(block, "include", spread) : null;
  const exc = block ? listAt(block, "exclude", spread) : null;
  const computed = [inc, exc].find((x): x is { computed: string } => !!x && "computed" in x);
  if (computed) return { runner: "vitest", config: cfg, include: [], exclude: () => true, computed: computed.computed };
  const incList = inc && "list" in inc ? [...inc.list, ...(inc.defaults ? VITEST_INCLUDE : [])] : VITEST_INCLUDE;
  const excList = exc && "list" in exc ? [...exc.list, ...(exc.defaults ? VITEST_EXCLUDE : [])] : VITEST_EXCLUDE;
  const excRe = excList.map(runnerGlobRegExp);
  return { runner: "vitest", config: inc || exc ? cfg : null, include: incList.map(runnerGlobRegExp), exclude: (rel) => excRe.some((r) => r.test(rel)) };
}

function jestOf(dir: string, pkg: Record<string, any>, deps: Record<string, unknown>): Runner | null {
  const cfg = firstThere(dir, [...CONFIG_EXTS.map((e) => `jest.config.${e}`), "jest.config.json"]);
  const text = cfg ? stripComments(read(path.join(dir, cfg)) ?? "") : pkg.jest ? JSON.stringify(pkg.jest) : "";
  if (!deps.jest && !cfg && !pkg.jest) return null;
  const where = cfg ?? (pkg.jest ? "package.json (jest)" : null);
  const obj = text ? configObject(text) : null;
  if (text && !obj) return { runner: "jest", config: where, include: [], exclude: () => true, computed: "the config is built at run time" };
  if (obj && valueAt(obj, "projects") >= 0) return { runner: "jest", config: where, include: [], exclude: () => true, computed: "it lists projects, each with its own globs" };
  const none = /^$/;
  const match = obj ? listAt(obj, "testMatch", none) : null;
  const regex = obj ? listAt(obj, "testRegex", none) : null;
  const ignore = obj ? listAt(obj, "testPathIgnorePatterns", none) : null;
  const computed = [match, regex, ignore].find((x): x is { computed: string } => !!x && "computed" in x);
  if (computed) return { runner: "jest", config: where, include: [], exclude: () => true, computed: computed.computed };
  let include: RegExp[];
  try { include = regex && "list" in regex ? regex.list.map((r) => new RegExp(r)) : (match && "list" in match ? match.list : JEST_MATCH).map(runnerGlobRegExp); }
  catch { return { runner: "jest", config: where, include: [], exclude: () => true, computed: "testRegex is not a pattern this reads" }; }
  let ign: RegExp[];
  try { ign = (ignore && "list" in ignore ? ignore.list : JEST_IGNORE).map((r) => new RegExp(r.replace(/<rootDir>/g, ""))); }
  catch { return { runner: "jest", config: where, include: [], exclude: () => true, computed: "testPathIgnorePatterns is not a pattern this reads" }; }
  return { runner: "jest", config: match || regex || ignore ? where : null, include, exclude: (rel) => ign.some((r) => r.test(`/${rel}`)) };
}

function filesUnder(full: string, cap: { left: number }): string[] {
  const out: string[] = [];
  const visit = (d: string, rel: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (cap.left <= 0) return;
      if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".")) visit(path.join(d, e.name), `${rel}${e.name}/`); }
      else if (e.isFile()) { out.push(`${rel}${e.name}`); cap.left--; }
    }
  };
  visit(full, "");
  return out;
}

/** Per runner, the files it would run that the walk did not read. `manifests`: the
 *  project's `package.json` paths; `skippedDirs`: folders not walked; `deferred`: files not read. */
export function runnerReach(root: string, manifests: readonly string[], skippedDirs: Record<string, number>, deferred: readonly string[]): RunnerReach[] {
  const out: RunnerReach[] = [];
  const cap = { left: WALK_CAP };
  for (const m of [...manifests].sort()) {
    const dir = path.posix.dirname(m) === "." ? "" : path.posix.dirname(m);
    let pkg: Record<string, any>;
    try { pkg = JSON.parse(read(path.join(root, m)) ?? ""); } catch { continue; }
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    const abs = path.join(root, dir);
    const inPkg = (rel: string) => !dir || rel.startsWith(`${dir}/`);
    const own = (rel: string) => (dir ? rel.slice(dir.length + 1) : rel);
    for (const r of [vitestOf(abs, deps), jestOf(abs, pkg, deps)]) {
      if (!r) continue;
      const cfg = r.config ? (dir ? `${dir}/${r.config}` : r.config) : null;
      // a computed list is said only where there is something it might reach
      if (r.computed) { if (Object.keys(skippedDirs).some(inPkg)) out.push({ runner: r.runner, package: dir, config: cfg, outside: [], computed: r.computed }); continue; }
      const runs = (rel: string) => r.include.some((re) => re.test(rel)) && !r.exclude(rel);
      const outside: RunnerReach["outside"] = [];
      for (const sd of Object.keys(skippedDirs).filter(inPkg).sort()) {
        const hits = filesUnder(path.join(root, sd), cap).map((f) => `${own(sd)}/${f}`).filter(runs);
        if (hits.length) outside.push({ dir: sd, files: hits.length, examples: hits.slice(0, 3).map((h) => (dir ? `${dir}/${h}` : h)), why: "a folder the walk skips" });
      }
      const late = deferred.filter((f) => inPkg(f) && runs(own(f)));
      if (late.length) outside.push({ dir: dir || ".", files: late.length, examples: late.slice(0, 3), why: "files the walk did not read (see Not read)" });
      if (outside.length) out.push({ runner: r.runner, package: dir, config: cfg, outside });
    }
  }
  return out;
}

/** The vitest / jest runners a package uses (`absDir` holds its package.json),
 *  with the globs they run or the reason they cannot be read. The same reading
 *  `runnerReach` makes, for test_commands.ts (which file does this runner run). */
export function packageRunners(absDir: string, pkg: Record<string, any>): Runner[] {
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  return [vitestOf(absDir, deps), jestOf(absDir, pkg, deps)].filter((r): r is Runner => !!r);
}
