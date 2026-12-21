// IMPORT ROOTS the code does not show (2026-11-03, M-DECLARED.1b). The linker
// reads sys.path edits in the code (scripts/syspath_roots.py); a root can also
// come from the configuration (py_config_roots.ts) or be said by a person:
//
//   .vibegraph/import-roots.json   { dir: "research" }               a project folder
//                                  { outOfTree: "/srv/kit",          a folder OUTSIDE
//                                    modules: ["kit"] }              the project
//
// pythonRootInputs is what the linker is handed: the configuration's roots and
// the AGREED entries (a proposal reaches nothing). importRootGaps is the
// zero-token report behind `vibegraph import-roots gaps`: imports no project
// module answers, grouped by the one project folder that would answer them;
// a name exactly one folder answers is a PROPOSAL, never a resolution.

import * as path from "path";
import { agreedEntries, defineRegistryKind, type RegistryEntry } from "./stated_registry.ts";
import { configRoots, type ConfigRoot } from "./py_config_roots.ts";
import { importGraph } from "./import_graph.ts";
import { languageForPath } from "../shared/languages.ts";

export interface ImportRootWhat {
  /** a project folder put on the search path ("" = the root) */
  dir?: string;
  /** a folder outside the project, where these modules live */
  outOfTree?: string;
  modules?: string[];
  /** the files it applies to (globs); every file when absent */
  files?: string[];
}

const DIR = /^(?!\/)(?!.*(^|\/)\.\.(\/|$))[\w.@+-]+(\/[\w.@+-]+)*$|^$/;
const OUTSIDE = /^(\/|\.\.\/)[^\s"'`]{0,239}$/;
const MODULE = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/;
const GLOB = /^[^\s"'`]{1,200}$/;
const strs = (x: unknown, re: RegExp) => Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === "string" && re.test(s));

export const IMPORT_ROOTS = defineRegistryKind<ImportRootWhat>({
  kind: "import-roots",
  file: path.join(".vibegraph", "import-roots.json"),
  validateWhat(w) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return "what is an object: { dir } or { outOfTree, modules }";
    const x = w as Record<string, unknown>;
    if ((x.dir === undefined) === (x.outOfTree === undefined)) return "say one of: dir (a project folder) or outOfTree (a folder outside it)";
    if (x.dir !== undefined && (typeof x.dir !== "string" || !DIR.test(x.dir))) return "dir is a folder relative to the project root, no `..`";
    if (x.outOfTree !== undefined && (typeof x.outOfTree !== "string" || !OUTSIDE.test(x.outOfTree))) return "outOfTree is an absolute path, or one starting ../";
    if (x.modules !== undefined && !strs(x.modules, MODULE)) return "modules is a list of module names";
    if (x.files !== undefined && !strs(x.files, GLOB)) return "files is a list of paths or globs";
    if (x.outOfTree !== undefined && !x.modules && !x.files) return "an out-of-tree root says which modules live there (modules) or which files it serves (files)";
    return null;
  },
  same: (a, b) => (a.dir ?? null) === (b.dir ?? null) && (a.outOfTree ?? null) === (b.outOfTree ?? null),
  describe: (w) => (w.outOfTree !== undefined
    ? `${(w.modules ?? []).join(", ") || "imports"} live outside the project at ${w.outOfTree}${w.files ? ` (for ${w.files.join(", ")})` : ""}`
    : `${w.dir || "the project root"}/ is on the module search path${w.files ? ` (for ${w.files.join(", ")})` : ""}`),
});

/** What the Python linker is handed beside the files. */
export interface PythonRootInputs {
  roots: Array<{ dir: string; source: string; files?: string[] }>;
  outside: Array<{ dir: string; modules?: string[]; files?: string[]; source: string }>;
}

export function pythonRootInputs(root: string, files: string[]): PythonRootInputs {
  // 2026-12-21: configRoots reads a launcher at root + its path, so it wants
  // project-relative paths; the server holds absolute ones, and a launcher's
  // PYTHONPATH went unread there while the CLI (relative) read it.
  const rel = files
    .map((f) => (path.isAbsolute(f) ? path.relative(root, f).split(path.sep).join("/") : f))
    .filter((f) => !f.startsWith(".."));
  const roots: PythonRootInputs["roots"] = configRoots(root, rel).map((r: ConfigRoot) => ({ dir: r.dir, source: r.source }));
  const outside: PythonRootInputs["outside"] = [];
  for (const e of agreedEntries<ImportRootWhat>(root, "import-roots")) {
    const source = `import-roots:${e.id}`;
    if (e.what.dir !== undefined) roots.push({ dir: e.what.dir, source, ...(e.what.files ? { files: e.what.files } : {}) });
    else outside.push({ dir: e.what.outOfTree!, source, ...(e.what.modules ? { modules: e.what.modules } : {}), ...(e.what.files ? { files: e.what.files } : {}) });
  }
  return { roots, outside };
}

// ── the gap report ─────────────────────────────────────────────────────

export interface RootGap {
  /** the folder that would answer, or null when several or none would */
  folder: string | null;
  candidates: string[];
  modules: string[];
  imports: Array<{ file: string; line: number; spelled: string }>;
}

/** Imports of a name no project module answers (and no table knows as a
 *  package), grouped by the project folders that hold a module of that name. */
export function importRootGaps(files: Record<string, any>, known: (pkg: string) => boolean): RootGap[] {
  const py = Object.keys(files).filter((f) => languageForPath(f)?.id === "python");
  const hasModule = (folder: string, top: string) => {
    const base = folder ? `${folder}/${top}` : top;
    return py.includes(`${base}.py`) || py.some((f) => f.startsWith(`${base}/`));
  };
  const folders = [...new Set(py.map((f) => path.posix.dirname(f)).flatMap((d) => d.split("/").map((_, i, a) => a.slice(0, i + 1).join("/"))))].concat([""]);
  const byTop = new Map<string, RootGap["imports"]>();
  for (const e of importGraph(files)) {
    if (e.to || !py.includes(e.from) || e.outOfTree || !e.spec || e.spec.startsWith(".")) continue;
    const top = e.spec.split(".")[0];
    if (known(top)) continue;
    byTop.set(top, [...(byTop.get(top) ?? []), { file: e.from, line: e.line, spelled: e.spec }]);
  }
  const groups = new Map<string, RootGap>();
  for (const [top, imports] of byTop) {
    const candidates = folders.filter((f) => hasModule(f, top)).sort();
    const key = candidates.length === 1 ? candidates[0] : `?${top}`;
    const g = groups.get(key) ?? { folder: candidates.length === 1 ? candidates[0] : null, candidates, modules: [], imports: [] };
    g.modules.push(top);
    g.imports.push(...imports);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.imports.length - a.imports.length);
}

/** The facts' proposals from the gaps: one root per folder that alone answers. */
export function proposeImportRoots(gaps: RootGap[], now = new Date()): RegistryEntry<ImportRootWhat>[] {
  return gaps.filter((g) => g.folder !== null).map((g) => ({
    id: `root:${g.folder || "."}`,
    what: { dir: g.folder! },
    cite: g.imports.slice(0, 5).map((i) => `${i.file}:${i.line}`),
    status: "proposed" as const, by: "facts" as const, at: now.toISOString(),
    why: `${g.imports.length} import(s) of ${g.modules.join(", ")} resolve only under ${g.folder || "the project root"}/, and nothing the code or its configuration shows puts it on the search path`,
  }));
}
