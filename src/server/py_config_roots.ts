// Folders a project's CONFIGURATION puts on Python's module search path
// (2026-11-03, M-DECLARED.1, a field review on a Python research platform).
// A sys.path edit in the code is read by the linker (scripts/syspath_roots.py);
// these are the other places a project says it, all read as literals:
//
//   pytest's `pythonpath` in pyproject.toml, pytest.ini, setup.cfg, tox.ini;
//   a `.pth` file in the project (one folder per line);
//   `PYTHONPATH=…` where a command is launched: a shell script, a package.json
//   script, a Procfile, a pm2 ecosystem file's `env`, a workflow's `env:`.
//
// A folder that does not exist in the project is not a root; a value built at
// run time (`$HOME/x`, `$(…)`) is not read. Each root is cited where it is said.

import * as fs from "fs";
import * as path from "path";
import { parse as parseToml } from "smol-toml";
import { languageForPath } from "../shared/languages.ts";
import { pm2Files } from "./infra_manifests.ts";

export interface ConfigRoot { dir: string; source: string }

const isDir = (abs: string) => { try { return fs.statSync(abs).isDirectory(); } catch { return false; } };
const read = (abs: string) => { try { return fs.readFileSync(abs, "utf-8"); } catch { return null; } };
const lineOf = (text: string, re: RegExp) => { const i = text.split("\n").findIndex((l) => re.test(l)); return i < 0 ? 1 : i + 1; };
const norm = (p: string) => path.posix.normalize(p.replace(/\\/g, "/")).replace(/^\.\/?$/, "").replace(/^\.\//, "").replace(/\/$/, "");

/** One path a configuration names, as a project folder (relative to `base`,
 *  else to the root), or null. */
function folder(root: string, raw: string, base = ""): string | null {
  let v = raw.trim().replace(/^["']|["']$/g, "");
  v = v.replace(/^(\$PWD|\$\{PWD\}|\$\(pwd\))(\/|$)/, "");
  if (!v || v === ".") v = ".";
  if (v.includes("$") || v.includes("`") || v.startsWith("~")) return null;
  const absRoot = path.resolve(root);
  if (path.isAbsolute(v)) {
    const rel = path.relative(absRoot, v);
    return rel.startsWith("..") || path.isAbsolute(rel) ? null : (isDir(v) ? norm(rel) : null);
  }
  for (const b of base ? [base, ""] : [""]) {
    const rel = norm(path.posix.join(b, v));
    if (rel.startsWith("..")) continue;
    if (isDir(path.join(absRoot, rel))) return rel;
  }
  return null;
}

const splitPaths = (v: string) => v.split(/[:\s]+/).map((x) => x.trim()).filter(Boolean);

/** Every folder the configuration puts on the module search path. */
export function configRoots(root: string, files: string[]): ConfigRoot[] {
  const out: ConfigRoot[] = [];
  const add = (dir: string | null, source: string) => { if (dir !== null && !out.some((r) => r.dir === dir)) out.push({ dir, source }); };

  // pytest
  const pyproject = read(path.join(root, "pyproject.toml"));
  if (pyproject) {
    try {
      const t = parseToml(pyproject) as { tool?: { pytest?: { ini_options?: { pythonpath?: unknown } } } };
      const pp = t.tool?.pytest?.ini_options?.pythonpath;
      const items = Array.isArray(pp) ? pp.map(String) : typeof pp === "string" ? splitPaths(pp) : [];
      for (const p of items) add(folder(root, p), `pyproject.toml:${lineOf(pyproject, /^\s*pythonpath\s*=/)}`);
    } catch { /* not TOML this parser reads: nothing said */ }
  }
  for (const [f, section] of [["pytest.ini", "pytest"], ["tox.ini", "pytest"], ["setup.cfg", "tool:pytest"]] as const) {
    const text = read(path.join(root, f));
    if (!text) continue;
    let inSection = false;
    text.split("\n").forEach((l, i) => {
      const head = /^\s*\[([^\]]+)\]/.exec(l);
      if (head) { inSection = head[1].trim() === section; return; }
      const m = inSection ? /^\s*pythonpath\s*=\s*(.*)$/.exec(l) : null;
      if (m) for (const p of splitPaths(m[1])) add(folder(root, p), `${f}:${i + 1}`);
    });
  }

  for (const r of packageRoots(root, pyproject)) add(r.dir, r.source);

  // .pth files at the root and one folder down
  const pth: string[] = [];
  for (const e of safeList(root)) {
    if (e.isFile() && e.name.endsWith(".pth")) pth.push(e.name);
    else if (e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules") for (const s of safeList(path.join(root, e.name))) if (s.isFile() && s.name.endsWith(".pth")) pth.push(`${e.name}/${s.name}`);
  }
  for (const f of pth) {
    const text = read(path.join(root, f)) ?? "";
    text.split("\n").forEach((l, i) => { if (l.trim() && !l.startsWith("#") && !l.startsWith("import ")) add(folder(root, l, path.posix.dirname(f)), `${f}:${i + 1}`); });
  }

  // PYTHONPATH where a command is launched
  const ASSIGN = /\bPYTHONPATH\s*=\s*("([^"]*)"|'([^']*)'|([^\s;&|]+))/g;
  const ENVKEY = /["']?PYTHONPATH["']?\s*:\s*["']([^"']+)["']/g;
  const launchers = files.filter((f) => languageForPath(f)?.id === "bash");
  for (const name of ["package.json", "Procfile"]) if (fs.existsSync(path.join(root, name))) launchers.push(name);
  // every pm2 process file, wherever it sits and whatever it is called (run_starts.ts)
  for (const rel of pm2Files(root)) if (!launchers.includes(rel)) launchers.push(rel);
  const wf = path.join(root, ".github", "workflows");
  for (const w of safeList(wf)) if (w.isFile() && /\.ya?ml$/.test(w.name)) launchers.push(`.github/workflows/${w.name}`);
  for (const f of launchers) {
    const text = read(path.join(root, f));
    if (!text || !text.includes("PYTHONPATH")) continue;
    const base = path.posix.dirname(f) === "." ? "" : path.posix.dirname(f);
    text.split("\n").forEach((l, i) => {
      for (const m of l.matchAll(ASSIGN)) for (const p of splitPaths(m[2] ?? m[3] ?? m[4] ?? "")) add(folder(root, p, base), `${f}:${i + 1}`);
      for (const m of l.matchAll(ENVKEY)) for (const p of splitPaths(m[1])) add(folder(root, p, base), `${f}:${i + 1}`);
    });
  }
  return out;
}

/** h009 (2026-11-09): the folder a build backend installs packages from. A
 *  `src/` layout puts `src/pkg` on the path as `pkg`, so without this `import
 *  pkg` from a test, an example or a script resolves to nothing. Read where the
 *  manifest says it (hatch `packages`, setuptools `where` / `package-dir`, poetry
 *  `from`, setup.cfg `package_dir` / `where`); otherwise the backends' shared
 *  default (flit, hatchling, setuptools, pdm, uv): a packaged project whose
 *  `src/` is not itself a package and holds one. */
function packageRoots(root: string, pyproject: string | null): ConfigRoot[] {
  const out: ConfigRoot[] = [];
  const add = (raw: string, source: string) => { const d = folder(root, raw); if (d !== null && d !== "" && !out.some((r) => r.dir === d)) out.push({ dir: d, source }); };
  type Tool = { hatch?: { build?: { targets?: { wheel?: { packages?: unknown } } } }; setuptools?: { "package-dir"?: Record<string, unknown>; packages?: { find?: { where?: unknown } } }; poetry?: { packages?: unknown } };
  let tool: Tool | undefined;
  if (pyproject) { try { tool = (parseToml(pyproject) as { tool?: Tool }).tool; } catch { /* unread */ } }
  const at = (re: RegExp) => `pyproject.toml:${lineOf(pyproject ?? "", re)}`;
  const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []);
  for (const p of list(tool?.hatch?.build?.targets?.wheel?.packages)) if (typeof p === "string" && p.includes("/")) add(path.posix.dirname(p), at(/^\s*packages\s*=/));
  for (const w of list(tool?.setuptools?.packages?.find?.where)) if (typeof w === "string") add(w, at(/^\s*where\s*=/));
  const pd = tool?.setuptools?.["package-dir"]?.[""];
  if (typeof pd === "string") add(pd, at(/package-dir/));
  for (const p of list(tool?.poetry?.packages)) if (p && typeof p === "object" && typeof (p as { from?: unknown }).from === "string") add((p as { from: string }).from, at(/\bfrom\s*=/));
  const cfg = read(path.join(root, "setup.cfg"));
  if (cfg) {
    let sec = "";
    cfg.split("\n").forEach((l, i) => {
      const head = /^\s*\[([^\]]+)\]/.exec(l);
      if (head) { sec = head[1].trim(); return; }
      const pdm = sec === "options" ? /^\s*package_dir\s*=\s*(?:=\s*)?(\S*)\s*$/.exec(l) : null;
      if (pdm?.[1]) add(pdm[1].replace(/^=/, ""), `setup.cfg:${i + 1}`);
      const wm = sec === "options.packages.find" ? /^\s*where\s*=\s*(\S+)/.exec(l) : null;
      if (wm) add(wm[1], `setup.cfg:${i + 1}`);
    });
  }
  if (out.length) return out;
  const manifest = ["pyproject.toml", "setup.cfg", "setup.py"].find((f) => fs.existsSync(path.join(root, f)));
  const src = path.join(root, "src");
  if (!manifest || !isDir(src) || fs.existsSync(path.join(src, "__init__.py"))) return out;
  const pkg = safeList(src).some((e) => e.isDirectory() && fs.existsSync(path.join(src, e.name, "__init__.py")));
  if (pkg) out.push({ dir: "src", source: manifest === "pyproject.toml" && pyproject?.includes("build-backend") ? `${at(/build-backend/)} (src layout, the build backend's default)` : `${manifest} (src layout, the build backends' default)` });
  return out;
}

function safeList(dir: string): fs.Dirent[] {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}
