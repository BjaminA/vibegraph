// ZONES INSIDE A FILE CACHE (2026-10-28, from a field review: two components
// wrote the same cache file in two shapes, an array and an object, while a
// docstring called one of them "the single writer", and the data lens was
// empty because a cache is files, not a store client). Each read and write of
// a path under a cache root becomes an operation on a FAMILY:
//   path.join(CACHE_DIR(), "company", cn, "accounts", "display_snapshot.json")
//   → company/{cn}/accounts/display_snapshot.json  (key company/*/accounts/…)
// The root is a name that says it is one (CACHE_ROOT, CACHE_DIR(), env.cacheRoot,
// a dataDir parameter); each later part is kept if it is a literal and becomes
// {name} if it is not. A path held in a local (`const p = path.join(…)`, then
// `path.join(p, "x.json")`) is followed in the same function, four deep; a
// project helper that writes or reads its own parameter (`writeJsonAtomic(p,
// obj)`) is followed one call. What each write SERIALISES is read as an array
// or an object when the code says so (a literal, a `T[]` / `Record<…>` type, a
// function's declared return), and what each read EXPECTS from a cast (`as
// T[]`) or a use (`rows.map`, `Object.keys(x)`); otherwise it is not known.
// Said, not decided: a path built at run time beyond these, and shell or Python
// writes, are not read (FILE_ZONE_LIMITS).

import { callsInText } from "./dataflow_text.ts";
import { patternMatches, scriptFileOps } from "./script_zones.ts";

export type Shape = "array" | "object" | "text";
export interface FileOp {
  op: "write" | "read";
  family: string;
  key: string;
  file: string;
  line: number;
  fn: string;
  nodeId: string;
  /** what a write serialises, and the fact it was read from */
  shape?: Shape;
  shapeWhy?: string;
  /** what a read is used as */
  expects?: Shape | "either";
  expectsWhy?: string;
  /** a project helper the call went through */
  via?: string;
  /** 2026-10-29: a test file's op: listed apart, never a writer or a reader */
  fixture?: true;
}
/** `possibleWriters` (2026-10-29): writes whose file name is decided at run time
 *  (script_zones.ts) and match this family; `fixtures`: a test file's ops */
export interface FileZone { key: string; family: string; writers: FileOp[]; readers: FileOp[]; possibleWriters?: FileOp[]; fixtures?: FileOp[] }

export const FILE_ZONE_LIMITS = [
  "a path is followed from a root whose name says it is a cache or data folder (CACHE_ROOT, CACHE_DIR(), cacheRoot, dataDir…), through path.join / path.resolve / a template, and locals of the same function four deep",
  "a project helper that writes or reads its own parameter is followed one call; a path built any other way at run time is not read",
  "a write's shape is read from a literal, a declared type or a function's declared return; a read's from a cast or a use (`.map`, `Object.keys`); otherwise it is not known",
  "shell (a redirect, mv, cp, tee) and Python (open(…, \"w\")) writes are read through the script's own variables and bindings (script_zones.ts); a file name the script decides at run time makes a pattern, a POSSIBLE writer of a family no writer was seen for, never counted as a second writer; shell reads are not read",
  "Python: every read and write the parser stamps with a path (pathlib, and the I/O catalogue's pandas, pyarrow, numpy… calls: `io-effects list`) is placed where the path is anchored (`Path(__file__).parents[k]`, a constant another module defines); a project's own reader or writer counts once a person agrees it (`io-effects gaps`, `io-effects propose`); a path built from a parameter or at run time is not placed",
];

const ROOT = /^(cache|output|data|store|storage|artifact|artefact)s?_?(root|dir|directory|path|base|folder)$/i;
const WRITE = /(^|\.)(writeFileSync|writeFile|appendFileSync|appendFile|outputFile|outputFileSync|outputJson|outputJsonSync|writeJson|writeJSON|writeJsonSync|createWriteStream)$/;
const READ = /(^|\.)(readFileSync|readFile|readJson|readJSON|readJsonSync|createReadStream)$/;
const RENAME = /(^|\.)(renameSync|rename|move|moveSync)$/;
const JOIN = /^(path\.)?(join|resolve)$|^(path|posix)\.(join|resolve)$/;

interface Node { id: string; type: string; name?: string; line?: number; parentId?: string | null; callTarget?: string; funcName?: string; args?: string[]; preview?: string; value?: string; annotation?: string; params?: string[]; returns?: string }
interface IrLike { language?: string; nodes?: Node[] }

const unq = (s: string) => /^\s*(["'])(.*)\1\s*$/.exec(s)?.[2] ?? null;
const lastName = (s: string) => s.replace(/\(\s*\)$/, "").split(".").pop() ?? s;

/** A parameter's declared type, from `name: T` / `name?: T` / `name = d`. */
function paramType(params: string[] | undefined, name: string): string | null {
  for (const p of params ?? []) {
    const m = /^\s*([A-Za-z_$][\w$]*)\??\s*:\s*(.+?)\s*(=.*)?$/.exec(p);
    if (m && m[1] === name) return m[2];
  }
  return null;
}
const paramIndex = (params: string[] | undefined, name: string) => {
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) return -1;
  const re = new RegExp(`^\\s*(\\.\\.\\.)?${name.replace(/\$/g, "\\$")}(?![\\w$])`);
  return (params ?? []).findIndex((p) => re.test(p));
};

/** array / object from a type's text, or null */
export function shapeOfType(t: string | null | undefined): Shape | null {
  if (!t) return null;
  const s = t.replace(/^Promise<(.+)>$/, "$1").trim();
  if (/\[\]$|^(Readonly)?Array<|^readonly .+\[\]$|^\[/.test(s)) return "array";
  if (/^(Record|Map|Partial|Readonly)<|^\{/.test(s)) return "object";
  if (/^string$/.test(s)) return "text";
  return null;
}

/** split `path.join(a, b)` / a template into parts; null when it is neither */
function partsOf(text: string): string[] | null {
  const t = text.trim();
  const tpl = /^`([^`]*)`$/.exec(t);
  if (tpl) {
    const out: string[] = [];
    for (const piece of tpl[1].split("/").filter(Boolean)) {
      const v = /^\$\{(.+)\}$/.exec(piece);
      out.push(v ? v[1] : JSON.stringify(piece));
    }
    return out;
  }
  const c = callsInText(t)[0];
  if (c && JOIN.test(c.callee) && t.startsWith(c.callee)) return c.args;
  return null;
}

export function deriveFileZones(files: Record<string, IrLike>, opts: Parameters<typeof scriptFileOps>[1] = {}): { zones: FileZone[]; ops: FileOp[] } {
  const ops = fileOps(files);
  // one project helper deep: a function that writes or reads its own parameter
  const named = (o: FileOp) => o.family.split("/").some((seg) => !seg.startsWith("{"));
  const all = [...ops, ...followHelpers(files)].filter(named);
  // 2026-10-29: and what shell and Python write under a root (script_zones.ts)
  const script = scriptFileOps(files as never, opts).filter(named);
  const zones = new Map<string, FileZone>();
  for (const o of [...all, ...script]) {
    const z = zones.get(o.key) ?? zones.set(o.key, { key: o.key, family: o.family, writers: [], readers: [] }).get(o.key)!;
    (o.op === "write" ? z.writers : z.readers).push(o);
  }
  // a pattern is a POSSIBLE writer of a family no writer was seen for
  for (const o of script.filter((x) => x.key.includes("*"))) {
    for (const z of zones.values()) {
      if (z.key === o.key || z.writers.length || !patternMatches(o.key, z.key)) continue;
      (z.possibleWriters ??= []).push(o);
    }
  }
  return { zones: [...zones.values()].sort((a, b) => a.key.localeCompare(b.key)), ops: [...all, ...script] };
}

/** `!Array.isArray(x)` then an early exit, in the node's subtree */
const NOT_ARRAY = /^\s*!\s*Array\.isArray\(\s*([A-Za-z_$][\w$]*)\s*\)/;
function exitsUnlessArray(nodes: Node[], scope: (x: Node) => boolean): Map<string, number> {
  const out = new Map<string, number>();
  for (const x of nodes) {
    if (x.type !== "if_stmt" || !scope(x)) continue;
    const m = NOT_ARRAY.exec((x as { condition?: string }).condition ?? "");
    if (m && nodes.some((y) => y.id.startsWith(`${x.id}/`) && (y.type === "return_stmt" || y.type === "raise_stmt"))) out.set(m[1], x.line ?? 0);
  }
  return out;
}

/** Functions that return or throw unless a parameter is an array: a call to
 *  one, before a write, says the value written is an array. */
function arrayValidators(files: Record<string, IrLike>): Map<string, { at: number; file: string; line: number }> {
  const out = new Map<string, { at: number; file: string; line: number }>();
  for (const [file, ir] of Object.entries(files)) {
    const nodes = ir.nodes ?? [];
    for (const def of nodes.filter((x) => x.type === "function_def" && x.name && (x.params ?? []).length)) {
      for (const [name, line] of exitsUnlessArray(nodes, (x) => x.id.startsWith(`${def.id}/`))) {
        const at = paramIndex(def.params, name);
        if (at >= 0 && !out.has(def.name!)) out.set(def.name!, { at, file, line });
      }
    }
  }
  return out;
}

function fileOps(files: Record<string, IrLike>): FileOp[] {
  const ops: FileOp[] = [];
  const validators = arrayValidators(files);
  for (const [file, ir] of Object.entries(files)) {
    if (ir.language && ir.language !== "jsts") continue;
    const nodes = ir.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const fnOf = (n: Node): Node | null => { let p = n.parentId ? byId.get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined; return p ?? null; };
    const inFn = (fn: Node | null) => (x: Node) => (fn ? x.id.startsWith(`${fn.id}/`) : !x.parentId);
    const binding = (fn: Node | null, name: string) => nodes.find((x) => x.type === "assignment" && x.name === name && inFn(fn)(x));
    const returnsOf = (name: string) => nodes.find((x) => x.type === "function_def" && x.name === name)?.returns ?? null;

    /** the parts of a path below its root, or null when no root is found */
    const resolve = (fn: Node | null, text: string, depth = 0): { parts: string[]; root: string } | null => {
      if (depth > 4) return null;
      const t = text.trim().replace(/\s*\+\s*["']\.tmp["']$/, "");
      const parts = partsOf(t);
      if (parts) {
        const [head, ...rest] = parts;
        if (head === undefined) return null;
        const up = resolve(fn, head, depth + 1);
        return up ? { parts: [...up.parts, ...rest], root: up.root } : null;
      }
      if (/^[A-Za-z_$][\w$.]*(\(\s*\))?$/.test(t)) {
        // a local is followed first: `cacheDir = path.join(CACHE_DIR(), "company", cn)` is
        // a folder inside the root, not the root, though its name says cache
        const b = binding(fn, t);
        if (b) {
          const src = b.callTarget && JOIN.test(b.callTarget) && b.args ? `${b.callTarget}(${b.args.join(", ")})` : (b.preview ?? "");
          const r = resolve(fn, src, depth + 1);
          if (r) return r;
        }
        if (ROOT.test(lastName(t))) return { parts: [], root: lastName(t) };
      }
      return null;
    };
    const hole = (e: string) => `{${/^[A-Za-z_$][\w$]*$/.test(e.trim()) ? e.trim() : ""}}`;
    const family = (parts: string[]) => {
      const segs = parts.flatMap((p) => {
        const s = unq(p);
        if (s !== null) return s.split("/").filter(Boolean);
        // a template keeps its words: `refine_${slug}.json` → refine_{slug}.json
        const tpl = /^`([^`]*)`$/.exec(p.trim());
        if (tpl) return tpl[1].replace(/\$\{([^}]*)\}/g, (_m, e: string) => hole(e)).split("/").filter(Boolean);
        return [hole(p)];
      });
      return { family: segs.join("/"), key: segs.map((s) => s.replace(/\{[^}]*\}/g, "*")).join("/") };
    };
    /** what `text` serialises */
    const shapeOf = (fn: Node | null, text: string, depth = 0): { shape: Shape; why: string } | null => {
      const t = text.trim();
      if (depth > 3) return null;
      const s = callsInText(t)[0];
      if (s && /^JSON\.stringify$/.test(s.callee) && t.startsWith("JSON.stringify")) return shapeOf(fn, s.args[0] ?? "", depth + 1);
      if (t.startsWith("[")) return { shape: "array", why: "an array literal" };
      if (t.startsWith("{")) return { shape: "object", why: "an object literal" };
      if (/\.(map|filter|slice|concat|flatMap|sort)\(/.test(t) || /^Array\.from\(/.test(t)) return { shape: "array", why: `\`${t.slice(0, 40)}\` builds a list` };
      if (/^Object\.fromEntries\(/.test(t)) return { shape: "object", why: "Object.fromEntries" };
      if (!/^[A-Za-z_$][\w$]*$/.test(t)) return null;
      const b = binding(fn, t);
      const declared = shapeOfType(b?.annotation) ?? shapeOfType(paramType(fn?.params, t));
      if (declared) return { shape: declared, why: `\`${t}\` is declared ${b?.annotation ?? paramType(fn?.params, t)}` };
      if (b?.callTarget) {
        const r = shapeOfType(returnsOf(lastName(b.callTarget)));
        if (r) return { shape: r, why: `\`${t}\` comes from ${lastName(b.callTarget)}(), declared to return ${returnsOf(lastName(b.callTarget))}` };
      }
      // checked to be an array before it is written: here, or by a validator it is handed to
      const here = exitsUnlessArray(nodes, inFn(fn)).get(t);
      if (here !== undefined) return { shape: "array", why: `the function returns unless \`Array.isArray(${t})\` (line ${here})` };
      for (const x of nodes.filter(inFn(fn))) {
        const v = validators.get(lastName(x.callTarget ?? x.funcName ?? ""));
        if (v && (x.args ?? [])[v.at]?.trim() === t) return { shape: "array", why: `\`${t}\` is checked to be an array by ${lastName(x.callTarget ?? x.funcName ?? "")}() (${v.file}:${v.line})` };
      }
      return b?.preview ? shapeOf(fn, b.preview.replace(/^await\s+/, ""), depth + 1) : null;
    };
    /** what a read's result is used as, in its function */
    const expectsOf = (fn: Node | null, read: Node): { expects: Shape | "either"; why: string } | null => {
      const names = new Set<string>();
      // the read's own assignment, or the assignment it sits in (`raw = JSON.parse(await readFile(p))`)
      for (let p: Node | undefined = read; p && p.type !== "function_def"; p = p.parentId ? byId.get(p.parentId) : undefined) {
        if (p.type === "assignment" && p.name) { names.add(p.name); break; }
      }
      const cast0 = read.type === "assignment" ? /\bas\s+(.+)$/.exec(read.preview ?? "")?.[1] : undefined;
      if (shapeOfType(cast0)) return { expects: shapeOfType(cast0)!, why: `read as ${cast0} (line ${read.line})` };
      // then what it is parsed into or cast as, a few names on
      for (let round = 0; round < 3; round++) {
        for (const x of nodes.filter(inFn(fn))) {
          if (x.type !== "assignment" || !x.name || !x.preview || names.has(x.name)) continue;
          if (![...names].some((v) => new RegExp(`JSON\\.parse\\(\\s*(await\\s+)?${v}\\b|^\\s*${v}\\s+as\\s`).test(x.preview!))) continue;
          names.add(x.name);
          const cast = /\bas\s+(.+)$/.exec(x.preview)?.[1];
          const s = shapeOfType(cast) ?? shapeOfType(x.annotation);
          if (s) return { expects: s, why: `read as ${cast ?? x.annotation} (line ${x.line})` };
        }
      }
      let arr: string | null = null, obj: string | null = null, check: string | null = null;
      for (const x of nodes.filter(inFn(fn))) {
        const c = `${x.callTarget ?? x.funcName ?? ""}`;
        for (const v of names) {
          if (new RegExp(`^${v}\\.(map|filter|forEach|reduce|find|some|every|flatMap)$`).test(c)) arr ??= `\`${c}\` (line ${x.line})`;
          if (/^Object\.(keys|entries|values)$/.test(c) && (x.args ?? []).some((a) => a.trim() === v)) obj ??= `\`${c}(${v})\` (line ${x.line})`;
          if (c === "Array.isArray" && (x.args ?? []).some((a) => a.trim() === v)) check ??= `Array.isArray(${v}) (line ${x.line})`;
        }
      }
      if (check) return { expects: "either", why: `checks which with ${check}` };
      if (arr && !obj) return { expects: "array", why: `used as a list: ${arr}` };
      if (obj && !arr) return { expects: "object", why: `used as an object: ${obj}` };
      return null;
    };
    const push = (op: FileOp["op"], fn: Node | null, at: Node, pathText: string, extra: Partial<FileOp>) => {
      const r = resolve(fn, pathText);
      if (!r || !r.parts.length) return;
      const f = family(r.parts);
      ops.push({ op, ...f, file, line: at.line ?? 0, fn: fn?.name ?? "(module)", nodeId: at.id, ...extra });
    };
    for (const n of nodes) {
      const callee = n.funcName ?? n.callTarget ?? "";
      const args = n.args ?? [];
      if (!callee || !args.length || (n.type !== "call" && n.type !== "assignment" && n.type !== "return_stmt")) continue;
      const fn = fnOf(n);
      if (WRITE.test(callee)) {
        const s = args[1] !== undefined ? shapeOf(fn, args[1]) : null;
        push("write", fn, n, args[0], s ? { shape: s.shape, shapeWhy: s.why } : {});
      } else if (RENAME.test(callee) && args[1] !== undefined) {
        push("write", fn, n, args[1], {});
      } else if (READ.test(callee)) {
        const e = expectsOf(fn, n);
        push("read", fn, n, args[0], e ? { expects: e.expects, expectsWhy: e.why } : {});
      }
    }
  }
  return ops;
}

/** A helper `h(p, obj)` whose own body writes `p` (directly or as `p + ".tmp"`
 *  renamed to `p`) is a write at each call to it, with the caller's path and
 *  the caller's data. */
function followHelpers(files: Record<string, IrLike>): FileOp[] {
  const helpers = new Map<string, { op: "write" | "read"; pathAt: number; dataAt: number | null; file: string }>();
  for (const [file, ir] of Object.entries(files)) {
    const nodes = ir.nodes ?? [];
    for (const def of nodes.filter((x) => x.type === "function_def" && x.name && (x.params ?? []).length)) {
      const inside = nodes.filter((x) => x.id.startsWith(`${def.id}/`));
      const local = new Map(inside.filter((x) => x.type === "assignment" && x.name && x.preview).map((x) => [x.name!, x.preview!]));
      const param = (text: string) => { const t = text.trim(); const p = paramIndex(def.params, t); if (p >= 0) return p; const via = local.get(t); return via ? paramIndex(def.params, via.replace(/\s*\+.*$/, "").trim()) : -1; };
      for (const x of inside) {
        const c = x.funcName ?? x.callTarget ?? "";
        const a = x.args ?? [];
        if ((WRITE.test(c) || RENAME.test(c)) && a.length) {
          const p = param(RENAME.test(c) ? a[1] ?? "" : a[0]);
          if (p < 0) continue;
          const data = WRITE.test(c) && a[1] ? /^JSON\.stringify\((\w+)/.exec(a[1].trim())?.[1] ?? a[1].trim() : null;
          const dataAt = data ? paramIndex(def.params, data) : null;
          const had = helpers.get(def.name!);
          if (!had || had.op !== "write" || (had.dataAt === null && dataAt !== null)) helpers.set(def.name!, { op: "write", pathAt: p, dataAt, file });
        } else if (READ.test(c) && a.length && param(a[0]) >= 0 && !helpers.has(def.name!)) {
          helpers.set(def.name!, { op: "read", pathAt: param(a[0]), dataAt: null, file });
        }
      }
    }
  }
  if (!helpers.size) return [];
  // re-run the per-file pass with each helper read as a write / read call
  const out: FileOp[] = [];
  for (const [file, ir] of Object.entries(files)) {
    const calls = (ir.nodes ?? []).filter((n) => (n.type === "call" || n.type === "assignment") && helpers.has(lastName(n.funcName ?? n.callTarget ?? "")));
    if (!calls.length) continue;
    const rewritten: IrLike = { ...ir, nodes: (ir.nodes ?? []).map((n) => {
      const h = helpers.get(lastName(n.funcName ?? n.callTarget ?? ""));
      if (!h || !calls.includes(n) || !n.args) return n;
      const args = [n.args[h.pathAt] ?? "", ...(h.dataAt !== null && h.dataAt >= 0 ? [n.args[h.dataAt] ?? ""] : [])];
      return { ...n, funcName: h.op === "write" ? "writeFile" : "readFile", callTarget: undefined, args, preview: n.preview };
    }) };
    for (const o of fileOps({ [file]: rewritten })) if (calls.some((c) => c.id === o.nodeId)) out.push({ ...o, via: lastName((ir.nodes ?? []).find((n) => n.id === o.nodeId)?.funcName ?? "") || undefined });
  }
  return out;
}
