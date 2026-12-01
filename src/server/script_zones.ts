// CACHE WRITES FROM SHELL AND PYTHON (2026-10-29, from a field review: the
// shell orchestrators that fill a cache wrote every file the TypeScript side
// read, and data-zones said "no writer" for four families and, of itself,
// "a shell redirect and a Python open() are not read yet"). The same family
// rule as file_zones.ts, read from two more languages:
//   - BASH: a write is a redirect (`> "$F"`, `>>`, the IR's `redirects`), the
//     target of `mv`/`cp`, or `tee`'s file; a path is a variable expanded
//     through the script's own assignments (each assignment of a reassigned
//     variable is one family), `${V%.json}` and `${V}.x` kept, to a variable
//     whose NAME says it is a cache or data root (CACHE_ROOT, DATA_DIR…);
//   - PYTHON: `open(p, "w"|"a"|"x")` and `json.dump(…, open(p, "w"))`, the
//     path through `os.path.join` / an f-string / `/` on a Path, and locals
//     and module bindings, to such a root;
//   - a segment the script decides at run time (`${SCRIPT_STEM}`) is a hole.
// A family with a hole the code fills at run time is a PATTERN: it is its own
// family, and it is listed as a POSSIBLE writer of a family the other readers
// name that no writer was seen for and that it matches; it never counts in the
// two-writer or the shape checks (which file it writes is decided at run time).
// Said, not decided: a temporary file (`.tmp`) and a lock are not families.

import type { FileOp } from "./file_zones.ts";
import { callsInText } from "./dataflow_text.ts";
import { PyPathIndex, pyStampedOps } from "./py_file_ops.ts";
import { projectIoOps, type IoEffectWhat } from "./io_effects.ts";
import type { RegistryEntry } from "./stated_registry.ts";

interface Node { id: string; type: string; name?: string; line?: number; parentId?: string | null; funcName?: string; callTarget?: string; args?: string[]; preview?: string; redirects?: Array<{ op: string; target: string }> }
interface IrLike { language?: string; nodes?: Node[] }

const ROOT = /^(cache|output|data|store|storage|artifact|artefact)s?_?(root|dir|directory|path|base|folder)$/i;
const SKIP_FILE = /\.(tmp|lock)(\.|$)|^\/dev\//;
/** a folder whose name says it is the cache or data root (`output_cache`, `data`) */
const ROOT_FOLDER = /^([\w-]*[_-])?(cache|output|data|store|storage|artifacts?|artefacts?)([_-][\w-]*)?$/i;
const unq = (s: string) => s.trim().replace(/^"(.*)"$/s, "$1").replace(/^'(.*)'$/s, "$1");

/** `company/{KEY}/{STEM}.json` → `company/*\/*.json` */
export const keyOfFamily = (family: string) => family.split("/").map((s) => s.replace(/\{[^}]*\}/g, "*")).join("/");

/** Does a pattern key (`company/*\/*\/*.json`) match a family key (`company/*\/accounts/x.json`)? */
export function patternMatches(pattern: string, key: string): boolean {
  const p = pattern.split("/"), k = key.split("/");
  if (p.length !== k.length) return false;
  return p.every((seg, i) => {
    if (!seg.includes("*")) return seg === k[i];
    const re = new RegExp(`^${seg.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
    return re.test(k[i].replace(/\*/g, "x"));
  });
}

function bashOps(file: string, nodes: Node[]): FileOp[] {
  const binds = new Map<string, Node[]>();
  for (const n of nodes) if (n.type === "assignment" && n.name) binds.set(n.name, [...(binds.get(n.name) ?? []), n]);
  /** each path a value can expand to, below a root: `{ parts, root }` */
  const expand = (text: string, depth: number, seen: Set<string>): Array<{ parts: string[]; root: string }> => {
    const t = unq(text);
    const m = /^\$\{?([A-Za-z_]\w*)(%[^}]*)?\}?(.*)$/s.exec(t);
    if (!m) return [];
    const [, name, cut, rest] = m;
    const suffix = (s: string) => (cut ? s.replace(new RegExp(`${cut.slice(1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\*/g, ".*")}$`), "") : s);
    const restParts = rest.split("/").filter(Boolean);
    const glue = (parts: string[]) => {
      const p = [...parts];
      if (p.length) p[p.length - 1] = suffix(p[p.length - 1]);
      if (rest && !rest.startsWith("/")) { const [first, ...more] = restParts; p[p.length - 1] = `${p[p.length - 1] ?? ""}${first ?? ""}`; return [...p, ...more]; }
      return [...p, ...restParts];
    };
    const own = (binds.get(name) ?? []).filter((b) => b.preview && !seen.has(b.id));
    const via = depth > 0 ? own.flatMap((b) => expand(b.preview!, depth - 1, new Set([...seen, b.id])).map((r) => ({ parts: glue(r.parts), root: r.root }))) : [];
    if (via.length) return via;
    // a root by name whose own value names no further root; what its value
    // spells after the root FOLDER is part of the family (`…/output_cache/charity`)
    if (ROOT.test(name)) {
      const tails = own.map((b) => { const segs = unq(b.preview!).split("/"); const i = segs.findIndex((s) => ROOT_FOLDER.test(s)); return i < 0 ? [] : segs.slice(i + 1).filter((s) => s && !s.includes("$")); });
      const tail = tails.find((t) => t.length) ?? [];
      return [{ parts: glue(tail), root: name }];
    }
    return [];
  };
  // the command substitution first: `$(basename "$S" .sh).json` holds a variable
  // of its own, and a bare `$S` stops at its name (it had eaten the segment's rest)
  const holes = (parts: string[]) => parts.map((s) => s.replace(/\$\([^)]*\)/g, "{…}").replace(/\$\{([A-Za-z_]\w*)[^}/]*\}|\$([A-Za-z_]\w*)|\$\$/g, (_m, a, b) => `{${a ?? b ?? "pid"}}`));
  const ops: FileOp[] = [];
  const add = (n: Node, target: string, how: string) => {
    for (const r of expand(target, 6, new Set())) {
      const segs = holes(r.parts).filter(Boolean);
      if (!segs.length || SKIP_FILE.test(segs[segs.length - 1])) continue;
      const family = segs.join("/");
      ops.push({ op: "write", family, key: keyOfFamily(family), file, line: n.line ?? 0, fn: "(script)", nodeId: n.id, via: how });
    }
  };
  for (const n of nodes) {
    if (n.type !== "call") continue;
    for (const r of n.redirects ?? []) add(n, r.target, `a redirect (${r.op})`);
    const c = n.funcName ?? "";
    const args = (n.args ?? []).filter((a) => !/^-/.test(a));
    if ((c === "mv" || c === "cp") && args.length >= 2) add(n, args[args.length - 1], c);
    if (c === "tee") for (const a of args) add(n, a, "tee");
  }
  return ops;
}

function pythonOps(file: string, nodes: Node[]): FileOp[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const fnOf = (n: Node) => { let p = n.parentId ? byId.get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined; return p ?? null; };
  const bound = (name: string, fn: Node | null) => nodes.find((x) => x.type === "assignment" && x.name === name && fn && x.id.startsWith(`${fn.id}/`)) ?? nodes.find((x) => x.type === "assignment" && x.name === name && !x.parentId);
  const resolve = (text: string, fn: Node | null, depth: number): { parts: string[]; root: string } | null => {
    if (depth < 0) return null;
    const t = text.trim();
    const join = /^(?:os\.path\.join|path\.join|Path|pathlib\.Path)\((.*)\)$/s.exec(t);
    const pieces = join ? join[1].split(/\s*,\s*/) : t.includes(" / ") ? t.split(/\s+\/\s+/) : /^f["']/.test(t) ? null : [t];
    if (!pieces && /^f["']/.test(t)) {
      const body = t.slice(2, -1);
      const segs = body.split("/").filter(Boolean);
      const head = /^\{([A-Za-z_]\w*)\}$/.exec(segs[0] ?? "");
      if (!head) return null;
      const up = resolve(head[1], fn, depth - 1);
      return up ? { parts: [...up.parts, ...segs.slice(1).map((s) => s.replace(/\{([^}]*)\}/g, (_m, v) => `{${/^\w+$/.test(v) ? v : ""}}`))], root: up.root } : null;
    }
    if (!pieces?.length) return null;
    const [head, ...rest] = pieces;
    const restParts = rest.flatMap((p) => (/^["']/.test(p) ? unq(p).split("/").filter(Boolean) : [`{${/^\w+$/.test(p) ? p : ""}}`]));
    if (pieces.length === 1 && /^[A-Za-z_]\w*$/.test(head)) {
      const b = bound(head, fn);
      const up = b?.preview ? resolve(b.preview, b.parentId ? fn : null, depth - 1) : null;
      if (up) return up;
      return ROOT.test(head) ? { parts: [], root: head } : null;
    }
    const up = resolve(head, fn, depth - 1);
    return up ? { parts: [...up.parts, ...restParts], root: up.root } : null;
  };
  const ops: FileOp[] = [];
  for (const n of nodes) {
    const c = n.funcName ?? n.callTarget ?? "";
    if (!/(^|\.)open$/.test(c)) continue;
    // `with open(p, "w") as f` is an assignment that keeps only its preview
    const args = n.args?.length ? n.args : (callsInText(n.preview ?? "").find((x) => x.callee === c)?.args ?? []);
    const mode = args[1] ?? "";
    if (!args.length || !/^["'][^"']*[wax]/.test(mode.trim())) continue;
    const r = resolve(args[0], fnOf(n), 5);
    if (!r) continue;
    const segs = r.parts.filter(Boolean);
    if (!segs.length || SKIP_FILE.test(segs[segs.length - 1])) continue;
    const family = segs.join("/");
    ops.push({ op: "write", family, key: keyOfFamily(family), file, line: n.line ?? 0, fn: fnOf(n)?.name ?? "(module)", nodeId: n.id, via: "open()" });
  }
  return ops;
}

/** The writes shell scripts and Python modules make under a cache or data root;
 *  2026-11-03 (M-DECLARED.3): and every Python read and write the parser
 *  stamped with a path (py_file_ops.ts), and the calls a project's agreed
 *  io-effects entries cover (io_effects.ts). */
export function scriptFileOps(files: Record<string, IrLike>, opts: { ioEffects?: ReadonlyArray<RegistryEntry<IoEffectWhat>>; extra?: readonly FileOp[] } = {}): FileOp[] {
  const out: FileOp[] = [];
  for (const [file, ir] of Object.entries(files)) {
    if (ir.language === "bash") out.push(...bashOps(file, ir.nodes ?? []));
    else if (ir.language === "python") out.push(...pythonOps(file, ir.nodes ?? []));
  }
  const py = Object.fromEntries(Object.entries(files).filter(([, ir]) => ir.language === "python")) as never;
  const index = new PyPathIndex(py);
  out.push(...pyStampedOps(py, keyOfFamily, new Set(out.map((o) => o.nodeId)), index));
  out.push(...projectIoOps(py, opts.ioEffects ?? [], keyOfFamily, index));
  // 2026-11-03 (M-DECLARED.4): what an agreed schedule's log redirect writes (schedules.ts)
  out.push(...(opts.extra ?? []));
  // one write site read twice through two assignments of one family is one op
  const seen = new Set<string>();
  return out.filter((o) => { const k = `${o.key}|${o.file}|${o.line}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
