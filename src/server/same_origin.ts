// Same-origin requests (2026-12-09, a field review of the edge grammar).
// A page and its background workers ask their own site's API with a URL that
// names no host: `ROOT + "api/map/interpret"` where ROOT is "../", or
// `new URL(path, SITE)` where SITE is `new URL("../", import.meta.url)`. That
// request goes to the server that serves the page, not to an outside service:
// it is an `http` hop to that server's route, not a `uses` line to fetch.
//
// Both sides are read here, over parsed data:
//   the caller   a URL whose base is the page itself (a relative literal, a
//                name bound to one, `import.meta.url`, `location`,
//                `document.baseURI`), its path the literal after the base; a
//                path that is a parameter of the calling function is read at
//                each caller of that function (one hop up)
//   the server   a Worker's `fetch` handler that compares the request's
//                pathname with a literal (`path === "/api/x"`,
//                `pathname.startsWith("/api/")`, `["/a", "/b"].includes(path)`)
//                serves that literal; a Worker that hands the rest to its
//                static assets (`env.ASSETS.fetch`) serves the page itself
// The page's mount point is not known: a relative path is taken from the
// site's root, and every hop says so.

import { posArgs, splitArgs, bindingOf, type Node } from "./edge_url_read.ts";
import { enclosingFn } from "./model_calls.ts";

type Files = Record<string, { nodes?: Node[]; edges?: Array<{ type?: string; source?: string; target?: string; targetFile?: string }> }>;
export interface EntryLike { id: string; kind?: string; file?: string; irNodeId?: string; framework?: string | null; metadata?: Record<string, unknown> }

/** The base of a URL that is the page itself. */
const PAGE_BASE = /^(import\.meta\.url|(self\.|window\.|globalThis\.)?location(\.(href|origin))?|document\.(baseURI|URL|location(\.href)?))$/;
const REL_LITERAL = /^["'`](\.{0,2}\/)*["'`]$|^["'`]["'`]$/;
const unq = (s: string) => s.trim().replace(/^["'`]|["'`]$/g, "");

/** Who calls a project function: (file, function id) → the call sites, from the linker's reference edges. */
export function callersIndex(files: Files): (file: string, fnId: string) => Array<{ file: string; nodeId: string }> {
  let idx: Map<string, Array<{ file: string; nodeId: string }>> | null = null;
  return (file, fnId) => {
    if (!idx) {
      idx = new Map();
      for (const [f, ir] of Object.entries(files)) for (const e of ir.edges ?? []) {
        if (e.type !== "reference" || !e.source || !e.target) continue;
        const k = `${e.targetFile ?? f}::${e.target}`;
        (idx.get(k) ?? idx.set(k, []).get(k)!).push({ file: f, nodeId: e.source });
      }
    }
    return idx.get(`${file}::${fnId}`) ?? [];
  };
}

/** Is this name (or expression) the page's own base? */
function isPageBase(expr: string, nodes: Node[], fn: string): boolean {
  const t = expr.trim();
  if (PAGE_BASE.test(t)) return true;
  if (!/^[A-Za-z_$][\w$]*$/.test(t)) return false;
  const b = bindingOf(nodes, t, fn);
  const p = typeof b?.preview === "string" ? b.preview.trim() : "";
  if (REL_LITERAL.test(p)) return true;
  const m = /^new\s+URL\((.*)\)$/s.exec(p);
  if (!m) return false;
  const [rel, base] = splitArgs(`URL(${m[1]})`);
  return !!rel && /^["'`][^:]*["'`]$/.test(rel.trim()) && !!base && PAGE_BASE.test(base.trim());
}

/** A relative path literal, as a path from the site's root. */
function rootPath(lit: string): string | null {
  const s = unq(lit).split("?")[0].split("#")[0].replace(/^(\.{1,2}\/)+/, "");
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || /\s/.test(s) || !/^[\w./${}\-]*$/.test(s)) return null;
  const path = `/${s.replace(/^\/+/, "")}`.split("/").map((seg) => (/\$\{|^\{/.test(seg) ? "*" : seg)).join("/");
  return path.replace(/\/+$/, "") || "/";
}

export type SameOriginRead = { paths: Array<{ path: string; at?: string }>; unread: number } | null;

/**
 * The same-origin paths one call asks for, or null when its URL is not the
 * page's own. `unread` counts callers (or the call itself) whose path is not a literal.
 */
export function sameOriginPaths(file: string, call: Node, nodes: Node[], files: Files, callersOf: (file: string, fnId: string) => Array<{ file: string; nodeId: string }>): SameOriginRead {
  const fn = enclosingFn(call.id);
  const arg = (posArgs(call)[0] ?? "").trim();
  if (!arg) return null;
  // ROOT + "api/x" + …  /  `${ROOT}api/x`
  const plus = arg.split(/\s*\+\s*/);
  if (plus.length > 1 && isPageBase(plus[0], nodes, fn)) {
    const p = /^["'`]/.test(plus[1] ?? "") ? rootPath(plus[1]) : null;
    return p ? { paths: [{ path: p }], unread: 0 } : { paths: [], unread: 1 };
  }
  const tpl = /^`\$\{\s*([A-Za-z_$][\w$.]*)\s*\}([^`$]*)/.exec(arg);
  if (tpl && isPageBase(tpl[1], nodes, fn)) {
    const p = rootPath(tpl[2]);
    return p ? { paths: [{ path: p }], unread: 0 } : { paths: [], unread: 1 };
  }
  // new URL(path, BASE)
  const nu = /^new\s+URL\((.*)\)$/s.exec(arg);
  if (nu) {
    const [rel, base] = splitArgs(`URL(${nu[1]})`);
    if (!rel || !base || !isPageBase(base, nodes, fn)) return null;
    if (/^["'`]/.test(rel.trim())) { const p = rootPath(rel); return p ? { paths: [{ path: p }], unread: 0 } : { paths: [], unread: 1 }; }
    // the path is a parameter of the calling function: read it at each caller
    const def = nodes.find((n) => n.id === fn);
    const params = Array.isArray(def?.params) ? (def!.params as unknown[]).map((p) => String(p).split(/[=:]/)[0].trim()) : [];
    const i = params.indexOf(rel.trim());
    if (i < 0) return { paths: [], unread: 1 };
    const out: SameOriginRead = { paths: [], unread: 0 };
    for (const c of callersOf(file, fn).slice(0, 40)) {
      const cn = (files[c.file]?.nodes ?? []).find((n) => n.id === c.nodeId);
      const a = cn ? posArgs(cn)[i] : undefined;
      const p = a && /^["'`]/.test(a.trim()) ? rootPath(a) : null;
      if (p) out.paths.push({ path: p, at: `${c.file}:${cn?.line ?? 0}` });
      else out.unread++;
    }
    return out.paths.length || out.unread ? out : { paths: [], unread: 1 };
  }
  return null;
}

/** The routes a Worker's fetch handler serves by comparing the request's pathname with a literal. */
export function workerRoutes(entries: ReadonlyArray<EntryLike>, files: Files): EntryLike[] {
  const out: EntryLike[] = [];
  for (const e of entries) {
    if (e.framework !== "worker" || e.kind !== "route" || !e.file || !e.irNodeId) continue;
    const nodes = files[e.file]?.nodes ?? [];
    const inside = nodes.filter((n) => n.id === e.irNodeId || n.id.startsWith(`${e.irNodeId}/`));
    // the name that holds the pathname: `const path = new URL(request.url).pathname`
    const holders = new Set(inside.filter((n) => n.type === "assignment" && /\.pathname\b/.test(String(n.preview ?? ""))).map((n) => String(n.name)));
    const isPath = (x: string) => /\.pathname$/.test(x.trim()) || holders.has(x.trim());
    const seen = new Set<string>();
    const add = (route: string, how: string) => {
      if (!route.startsWith("/") || seen.has(route)) return;
      seen.add(route);
      out.push({ ...e, metadata: { ...(e.metadata ?? {}), route, routeFrom: how } });
    };
    for (const n of inside) {
      const cond = String(n.condition ?? "");
      if (n.type !== "if_stmt" || !cond) continue;
      for (const m of cond.matchAll(/([\w$.]+)\s*===?\s*["'`](\/[^"'`]*)["'`]|["'`](\/[^"'`]*)["'`]\s*===?\s*([\w$.]+)/g)) {
        if (isPath(m[1] ?? m[4] ?? "")) add(m[2] ?? m[3], `${e.file}:${n.line} (${cond.slice(0, 80)})`);
      }
      for (const m of cond.matchAll(/([\w$.]+)\.startsWith\(\s*["'`](\/[^"'`]*)["'`]\s*\)/g)) {
        if (isPath(m[1])) add(`${m[2].replace(/\/$/, "")}/*`, `${e.file}:${n.line} (${cond.slice(0, 80)})`);
      }
      for (const m of cond.matchAll(/\[([^\]]*)\]\.includes\(\s*([\w$.]+)\s*\)/g)) {
        if (isPath(m[2])) for (const lit of m[1].matchAll(/["'`](\/[^"'`]*)["'`]/g)) add(lit[1], `${e.file}:${n.line} (${cond.slice(0, 80)})`);
      }
    }
  }
  return out;
}

/** The Worker that serves the page itself: its fetch handler hands the rest to its static assets. */
export function pageServer(entries: ReadonlyArray<EntryLike>, files: Files): EntryLike | null {
  const servers = entries.filter((e) => e.framework === "worker" && e.kind === "route" && e.file && e.irNodeId
    && (files[e.file]?.nodes ?? []).some((n) => (n.id === e.irNodeId || n.id.startsWith(`${e.irNodeId}/`)) && /\bASSETS\.fetch\b|\bserveStatic\b|\bgetAssetFromKV\b/.test(String(n.callTarget ?? n.funcName ?? n.value ?? n.preview ?? ""))));
  return servers.length === 1 ? servers[0] : null;
}
