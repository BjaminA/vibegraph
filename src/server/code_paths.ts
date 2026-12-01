// WHICH FILES A CALL TOUCHES, AS A PATTERN (2026-10-30, a field review's §8 D:
// "with path values, `json.loads(Path(<glob>).read_text())` binds the result
// to a collection"). The IR keeps a path the way the code spells it; this reads
// that text into segments, each a literal, `*` from a glob, or a `{name}` the
// code decides at run time:
//
//   root / "data" / "jobs" / f"{slug}.json"     → {root}/data/jobs/{slug}.json
//   os.path.join(DATA, "jobs", name)            → (DATA's value)/jobs/{name}
//   (root / "data" / kind).glob("*.json")       → {root}/data/{kind}/*.json
//   path.join(dir, `${id}.json`)                → {dir}/{id}.json
//
// A name is followed through what the IR says it holds: literal values (a loop
// over a literal tuple, a literal binding, its callers' literals; script_fold's
// `literalValues`, so `kind` over a tuple of five folder names is five paths),
// a binding in the function or the module, the `for` loop that binds it; else
// it stays `{name}`. A pattern MATCHES a glob when its last segments match the
// glob's and anything before them is run-time (the project's root, usually).
// At most MAX_ALTS alternatives a path.

import { foldContext, literalValues, type FoldContext } from "../../scripts/frontends/script_fold.mjs";

const MAX_ALTS = 12, DEPTH = 5;
export interface PathNode { id: string; type: string; parentId?: string | null; name?: string; preview?: string; target?: string; iterName?: string; args?: string[]; funcName?: string; callTarget?: string; value?: string; line?: number; endLine?: number }
export interface PathCtx { fold: FoldContext; files: Record<string, { nodes?: PathNode[] }>; byId: Map<string, Map<string, PathNode>> }

export function pathCtx(files: Record<string, { nodes?: PathNode[] }>): PathCtx {
  const byId = new Map<string, Map<string, PathNode>>();
  for (const [f, ir] of Object.entries(files)) byId.set(f, new Map((ir.nodes ?? []).map((n) => [n.id, n])));
  return { fold: foldContext(files), files, byId };
}

const unq = (s: string) => s.trim().replace(/^(["'])(.*)\1$/s, "$2");
const IDENT = /^[A-Za-z_$][\w$]*$/;

/** Split on a separator at the top level only (not inside brackets or strings). */
function splitTop(text: string, sep: RegExp): string[] {
  const out: string[] = []; let depth = 0, q = "", cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { cur += ch; if (ch === q && text[i - 1] !== "\\") q = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { q = ch; cur += ch; continue; }
    if ("([{".includes(ch)) depth++;
    if (")]}".includes(ch)) depth--;
    if (depth === 0) { const m = sep.exec(text.slice(i)); if (m && m.index === 0) { out.push(cur); cur = ""; i += m[0].length - 1; continue; } }
    cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter((s) => s.length);
}

const enclosing = (ctx: PathCtx, file: string, node: PathNode, type: string): PathNode | null => {
  const ids = ctx.byId.get(file);
  for (let p = node.parentId ? ids?.get(node.parentId) : undefined; p; p = p.parentId ? ids?.get(p.parentId) : undefined) if (p.type === type) return p;
  return null;
};

/** The path a text spells, as alternatives of segments. */
export function segmentsOf(ctx: PathCtx, file: string, node: PathNode, text: string, depth = DEPTH): string[][] {
  const t = text.trim().replace(/,\s*(?:encoding|mode|errors|newline)\s*=.*$/s, "");
  if (!t || depth < 0) return [["{?}"]];
  const lit = /^(["'])(.*)\1$/s.exec(t);
  if (lit) return [lit[2].split("/").filter(Boolean)];
  // wrappers that keep the path: str(x), Path(x), sorted(x), list(x), resolve()
  const wrap = /^(?:str|Path|pathlib\.Path|PurePath|sorted|list|os\.fspath|path\.resolve|path\.normalize)\((.*)\)$/s.exec(t);
  if (wrap && splitTop(wrap[1], /,/).length === 1) return segmentsOf(ctx, file, node, wrap[1], depth - 1);
  const call = /^(?:os\.path\.join|path\.join|path\.resolve|posix\.join|Path|pathlib\.Path)\((.*)\)$/s.exec(t);
  if (call) return joinAlts(splitTop(call[1], /,/).map((a) => segmentsOf(ctx, file, node, a, depth - 1)));
  // x.glob("*.json") / x.rglob(...)
  const glob = /^(.*)\.(r?glob)\((["'])([^"']*)\3\)$/s.exec(t);
  if (glob) return joinAlts([segmentsOf(ctx, file, node, glob[1], depth - 1), [[...(glob[2] === "rglob" ? ["**"] : []), ...glob[4].split("/").filter(Boolean)]]]);
  const paren = /^\((.*)\)$/s.exec(t);
  if (paren) return segmentsOf(ctx, file, node, paren[1], depth - 1);
  // `path or DEFAULT` / `a || b` / `a ?? b`: either side may be the path
  const either = splitTop(t, /\s(?:or|\|\||\?\?)\s/);
  if (either.length > 1) return either.flatMap((a) => segmentsOf(ctx, file, node, a, depth - 1)).slice(0, MAX_ALTS);
  const slash = splitTop(t, /\s\/\s/);
  if (slash.length > 1) return joinAlts(slash.map((a) => segmentsOf(ctx, file, node, a, depth - 1)));
  // f"…{x}…" and `…${x}…`: each placeholder followed like a name
  const tmpl = /^f(["'])(.*)\1$/s.exec(t) ?? /^`(.*)`$/s.exec(t);
  if (tmpl) {
    const body = tmpl[2] ?? tmpl[1];
    const re = /\$?\{([^}]*)\}/g;
    const parts: string[][][] = []; let at = 0;
    for (const m of body.matchAll(re)) {
      parts.push([[body.slice(at, m.index)]]);
      const inner = m[1].trim();
      const vals = IDENT.test(inner) ? valuesFor(ctx, file, node, inner, depth - 1) : [[`{${inner.replace(/\W.*$/, "") || "?"}}`]];
      parts.push(vals.map((v) => [v.join("/")]));
      at = m.index! + m[0].length;
    }
    parts.push([[body.slice(at)]]);
    return product(parts).map((p) => p.join("").split("/").filter(Boolean));
  }
  if (IDENT.test(t) || /^self\.\w+$/.test(t)) return valuesFor(ctx, file, node, t, depth - 1);
  if (/\.parent$|__file__|__dirname|import\.meta/.test(t)) return [["{here}"]];
  return [["{?}"]];
}

/** A name's path: its literal values, else its binding, else the loop that binds it, else `{name}`. */
function valuesFor(ctx: PathCtx, file: string, node: PathNode, name: string, depth: number): string[][] {
  if (!name.startsWith("self.")) {
    const vals = literalValues(ctx.fold, file, node as never, name);
    if (vals.length) return vals.slice(0, MAX_ALTS).map((v) => v.split("/").filter(Boolean));
  }
  if (depth < 0) return [[`{${name}}`]];
  const nodes = ctx.files[file]?.nodes ?? [];
  // the loop that binds it, nearest first
  for (let p = node.parentId ? ctx.byId.get(file)?.get(node.parentId) : undefined; p; p = p.parentId ? ctx.byId.get(file)?.get(p.parentId) : undefined) {
    if (p.type === "for_loop" && p.target === name && p.iterName && !IDENT.test(p.iterName)) return segmentsOf(ctx, file, p, p.iterName, depth);
  }
  // a binding in the function, else at module level (the last one written before the use)
  const fn = enclosing(ctx, file, node, "function_def");
  const bound = nodes.filter((n) => n.type === "assignment" && n.name === name && typeof n.preview === "string" && n.id !== node.id
    && (fn ? n.id.startsWith(`${fn.id}/`) : !n.parentId) && (n.line ?? 0) <= (node.line ?? Infinity));
  const b = bound[bound.length - 1] ?? (fn ? nodes.find((n) => n.type === "assignment" && n.name === name && !n.parentId && typeof n.preview === "string") : undefined);
  if (b?.preview) return segmentsOf(ctx, file, b, b.preview, depth);
  return [[`{${name}}`]];
}

function joinAlts(parts: string[][][]): string[][] {
  return product(parts).map((p) => p.flat());
}

function product<T>(parts: T[][]): T[][] {
  let acc: T[][] = [[]];
  for (const opts of parts) { acc = acc.flatMap((a) => opts.map((o) => [...a, o])); if (acc.length > MAX_ALTS) acc = acc.slice(0, MAX_ALTS); }
  return acc;
}

const segRe = (seg: string) => new RegExp(`^${seg.split(/(\{[^}]*\}|\*\*|\*)/).map((x) => (/^\{.*\}$/.test(x) ? "[^/]+" : x === "*" || x === "**" ? "[^/]*" : x.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`);
const runTime = (seg: string) => /^\{[^}]*\}$/.test(seg) || seg === "**" || seg === "." || seg === "..";

/** Does a pattern (segments) name files a glob names? Its last segments match the glob's; anything before is run-time. */
export function matchesGlob(pattern: string[], glob: string): boolean {
  const g = glob.replace(/\s+\(.*\)$/, "").split("/").filter(Boolean);
  const p = pattern.filter((s) => s !== ".");
  if (p.length < g.length) return false;
  const head = p.slice(0, p.length - g.length), tail = p.slice(p.length - g.length);
  if (!head.every(runTime)) return false;
  // evidence: at least one literal segment the glob spells too (`{dir}/{name}.json` matches nothing)
  if (!tail.some((seg, i) => g[i] !== "*" && seg === g[i])) return false;
  return tail.every((seg, i) => {
    if (g[i] === "*") return true;
    if (runTime(seg) || seg.includes("*") || seg.includes("{")) return segRe(seg).test(g[i]);
    return seg === g[i];
  });
}
