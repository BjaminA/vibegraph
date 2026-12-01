// PYTHON'S FILE READS AND WRITES, FROM THE PARSER'S STAMPS (2026-11-03,
// M-DECLARED.3). A field review on a Python research platform: its data store
// is reached through `ROOT / ".data" / …` with pandas, pyarrow and pathlib, and
// data-zones found 0 file families, because the zones read only `open(p, "w")`
// under a root whose NAME says cache or data. The parser already says where a
// file effect goes (`effectKind: fs`, `effectOp`, `fsPath`: receiver_types.py
// and the I/O catalogue, io_catalogue.py); here those stamps become zone ops:
//
//   `<file>/../../.data/bars/{sym}.parquet`   anchored at the file: the project
//                                            path `.data/bars/{sym}.parquet`
//   `<cwd>/out/x.csv`                        relative to where it runs, read as
//                                            the project root, and said so
//   `{ROOT}/x`                               ROOT a constant this module or one
//                                            it imports defines (`pathValue`,
//                                            followed through the import graph)
//   `{CACHE_DIR}/x`                          a name nothing defines, read as a
//                                            root when it says it is one
// A path outside the project (absolute, `<home>`, or climbing past the root)
// is not a zone. A check on a path (`exists`, `glob`, `mkdir`) is not a read
// or a write of data. A project's own call no catalogue entry covers comes
// from `.vibegraph/io-effects.json` (io_effects.ts): its argument is read the
// same way.

import * as path from "path";
import type { FileOp } from "./file_zones.ts";
import { pyImportNames, pyResolvedModule } from "../shared/py_imports.ts";

type Node = Record<string, any>;
type Files = Record<string, { nodes?: Node[]; modulePath?: string; language?: string }>;

const ROOT_NAME = /^(cache|output|data|store|storage|artifact|artefact)s?_?(root|dir|directory|path|base|folder)$/i;
/** A look at the filesystem, not a read of data: a check or a listing. */
export const PATH_CHECK = /(^|\.)(exists|is_file|is_dir|stat|lstat|glob|rglob|iterdir|samefile|is_symlink|readlink|owner|group|resolve|listdir|isfile|isdir|getsize|getmtime)$/;
/** ...and what makes or moves a folder or a file without its contents. */
const STRUCTURAL = new RegExp(`${PATH_CHECK.source}|(^|\\.)(mkdir|makedirs|touch|chmod|unlink|rmdir|remove|rename|replace)$`);
const SKIP_FILE = /\.(tmp|lock)(\.|$)/;

/** The constants and imports a file's paths are read through. */
export class PyPathIndex {
  private readonly files: Files;
  private readonly byModule = new Map<string, string>();
  private readonly consts = new Map<string, Map<string, string>>();
  private readonly imports = new Map<string, Map<string, { module: string; name?: string }>>();

  constructor(files: Files) {
    this.files = files;
    for (const [f, ir] of Object.entries(files)) {
      if (ir.language !== "python") continue;
      if (ir.modulePath) this.byModule.set(ir.modulePath, f);
      const c = new Map<string, string>(), im = new Map<string, { module: string; name?: string }>();
      for (const n of ir.nodes ?? []) {
        if (n.type === "assignment" && !n.parentId && n.name && typeof n.pathValue === "string") c.set(n.name, n.pathValue);
        if (n.type === "import" || n.type === "import_from") {
          for (const x of pyImportNames(n)) {
            const module = pyResolvedModule(n, x.spelled, ir.modulePath ?? "");
            im.set(x.binding, x.name ? { module, name: x.name } : { module });
          }
        }
      }
      this.consts.set(f, c);
      this.imports.set(f, im);
    }
  }

  /** The path text a name stands for in a file, and the file it is said in. */
  name(file: string, name: string): { pv: string; file: string } | null {
    const [head, attr] = name.split(".", 2);
    const own = !attr ? this.consts.get(file)?.get(head) : undefined;
    if (own) return { pv: own, file };
    const imp = this.imports.get(file)?.get(head);
    if (!imp) return null;
    const target = imp.name && !attr ? this.byModule.get(imp.module) : attr ? this.byModule.get(imp.name ? `${imp.module}.${imp.name}` : imp.module) : undefined;
    const sym = attr ?? imp.name;
    const pv = target && sym ? this.consts.get(target)?.get(sym) : undefined;
    return pv ? { pv, file: target! } : null;
  }

  /** A project path family for a path text, or null when it is not one. */
  family(file: string, fsPath: string, depth = 0): { family: string; via: string } | null {
    if (depth > 4) return null;
    const segs = fsPath.split("/");
    let parts: string[];
    let via = "anchored at the file";
    const head = segs[0];
    // `<file>` is the file itself: `<file>/..` its folder
    if (head === "<file>") parts = file.split("/");
    else if (head === "<cwd>") { parts = []; via = "relative to where it runs, read as the project root"; }
    else if (/^\{[A-Za-z_][\w.]*\}$/.test(head)) {
      const name = head.slice(1, -1);
      const hit = this.name(file, name);
      if (hit) {
        const up = this.family(hit.file, hit.pv, depth + 1);
        if (!up) return null;
        parts = up.family ? up.family.split("/") : [];
        via = `through ${name} (${hit.file})`;
      } else if (ROOT_NAME.test(name.split(".").pop() ?? "")) { parts = []; via = `under ${name}`; }
      else return null;
    } else return null;
    for (const s of segs.slice(1)) {
      if (!s || s === ".") continue;
      if (s === "..") { if (!parts.length) return null; parts.pop(); } else parts.push(s);
    }
    return { family: parts.join("/"), via };
  }
}

const fnOf = (n: Node, byId: Map<string, Node>): string => {
  let p = n.parentId ? byId.get(n.parentId) : undefined;
  while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined;
  return p?.name ?? "(module)";
};

/** Every Python read and write the parser stamped with a path, as zone ops
 *  (`skip`: node ids another reader already took). */
export function pyStampedOps(files: Files, keyOf: (family: string) => string, skip: ReadonlySet<string> = new Set(), index = new PyPathIndex(files)): FileOp[] {
  const out: FileOp[] = [];
  for (const [file, ir] of Object.entries(files)) {
    if (ir.language !== "python") continue;
    const nodes = ir.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const n of nodes) {
      if (n.effectKind !== "fs" || (n.effectOp !== "read" && n.effectOp !== "write") || typeof n.fsPath !== "string" || skip.has(n.id)) continue;
      const callee = String(n.funcName ?? n.callTarget ?? "");
      if (STRUCTURAL.test(callee)) continue;
      const fam = index.family(file, n.fsPath);
      if (!fam || !fam.family || !fam.family.split("/").some((s) => !s.startsWith("{")) || SKIP_FILE.test(fam.family)) continue;
      out.push({ op: n.effectOp, family: fam.family, key: keyOf(fam.family), file, line: n.line ?? 0, fn: fnOf(n, byId), nodeId: n.id, via: `${callee || "a file effect"}, ${fam.via}` });
    }
  }
  return out;
}

/** The path text a Python argument spells, in the parser's own form, for a
 *  call the parser did not stamp (a project's helper, io_effects.ts): a
 *  literal, a constant, or `NAME / "a" / f"{x}.csv"`. */
export function pyArgPath(file: string, arg: string, index: PyPathIndex): string | null {
  const t = arg.trim();
  const lit = (s: string): string | null => {
    const m = /^([rbuRBUfF]{0,2})["']([^"']*)["']$/.exec(s.trim());
    if (!m) return null;
    const v = m[1].toLowerCase().includes("f") ? m[2].replace(/\{([^}]*)\}/g, (_x, g) => `{${/^\s*[A-Za-z_]\w*\s*$/.test(g) ? g.trim() : ""}}`) : m[2];
    return v.replace(/^\.\//, "");
  };
  const pieces = t.replace(/^(?:str|Path|pathlib\.Path)\((.*)\)$/s, "$1").split(/\s+\/\s+/);
  const [head, ...rest] = pieces;
  const first = lit(head);
  let base: string | null;
  if (first !== null) base = first.startsWith("/") ? null : `<cwd>/${first}`;
  else if (/^[A-Za-z_][\w.]*$/.test(head)) base = index.name(file, head) ? `{${head}}` : ROOT_NAME.test(head.split(".").pop() ?? "") ? `{${head}}` : null;
  else base = null;
  if (base === null) return null;
  for (const r of rest) { const v = lit(r); base += `/${v ?? `{${/^[A-Za-z_]\w*$/.test(r) ? r : ""}}`}`; }
  return base;
}
