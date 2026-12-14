// Where a call goes, read from the IR (PLAN-M-EXPLAIN E4, split out of
// edge_channels.ts on 2026-12-09 for a field review of the edge grammar).
// One call site becomes one or more ITEMS: the request it makes, with the URL
// it names (a literal, or the constant or local binding it reads, one hop),
// or, when the URL is a parameter of the project function the call sits in
// (an HTTP funnel), one item per CALLER of that function, its argument read
// there (one hop up). Two sites that are one request (a `fetch` and the
// `r.text()` on its result) are one item. Nothing is guessed from a name.

import { enclosingFn } from "./model_calls.ts";

export type Node = Record<string, unknown> & { id: string; type?: string; line?: number };
export interface UrlInputs {
  nodeAt: (file: string, nodeId: string) => Node | null;
  fileNodes: (file: string) => Node[] | null;
  /** the call sites of a project function: for a URL a funnel takes as a parameter */
  callersOf?: (file: string, fnId: string) => ReadonlyArray<{ file: string; nodeId: string }>;
}
export interface Url {
  scheme: string; host: string;
  /** the variable that can replace this URL: what is read is the code's default */
  defaultOf?: string;
}
export interface Item {
  file: string;
  /** file:line, and "(through f)" for a caller of a funnel */
  at: string;
  /** one request: the node that carries its URL, or its effectful call */
  key: string;
  /** the call and the nodes it reads: for the checks */
  nodes: Node[];
  url: Url | null;
  /** the funnel this item was read through */
  via?: string;
}

/** `http.https://host/.extraheader` is a git setting's key, not where the command goes. */
const URL_RE = /^\s*[fF]?[`"']?(?!http\.)([a-z][a-z0-9+.-]*):\/\/([^/"'`\s:?#]*)/i;
/** A URL whose first part is a name: `f"{BASE}/x"`, `` `${BASE}/x` ``, `BASE + "/x"`. */
const LEAD_NAME = /^\s*(?:[fF]?["'`]\$?\{\s*((?:(?:self|cls|this)\.)?[A-Za-z_$][\w$]*)\s*\}|"\$([A-Za-z_]\w*)|((?:(?:self|cls|this)\.)?[A-Za-z_$][\w$]*)\s*\+)/;
/** A setting with a URL for its default: `${X:-https://…}`, `process.env.X || "https://…"`, `os.environ.get("X", "https://…")`. */
const DEFAULTED = [
  /^\s*"?\$\{([A-Za-z_]\w*):?-([a-z][a-z0-9+.-]*):\/\/([^/"'}\s:?#]*)/i,
  /^\s*(?:process\.env|import\.meta\.env|env)\.([A-Za-z_]\w*)\s*(?:\|\||\?\?)\s*["'`]([a-z][a-z0-9+.-]*):\/\/([^/"'`\s:?#]*)/i,
  /^\s*os\.(?:environ\.get|getenv)\(\s*["']([A-Za-z_]\w*)["']\s*,\s*["']([a-z][a-z0-9+.-]*):\/\/([^/"'\s:?#]*)/i,
];
/** How many names are followed from a call to the constant that holds its URL. */
const MAX_HOPS = 3;
const IDENT = /^[A-Za-z_$][\w$]*$/;
export const UNNAMED = "URL not named";
const LOOPBACK = /^(127\.|localhost$|\[?::1\]?$)/i;
export const isLoopback = (u: Url | null) => !!u && LOOPBACK.test(u.host);
/** The destination an item goes to: scheme://host, or that no URL is named. */
/** Where a request goes: `scheme://host`, or UNNAMED when no URL is read or its
 *  host is built at run time (`https://${host}`, `{API_HOST}`): the scheme
 *  still says its protection, but it names no destination to draw. */
export const destOf = (u: Url | null) => (u && !/[{}$]/.test(u.host) ? `${u.scheme}://${u.host.toLowerCase()}` : UNNAMED);

/** The top-level arguments of `callee(a, b, c)` in a source text. */
export function splitArgs(text: string): string[] {
  const open = text.indexOf("(");
  if (open < 0) return [];
  const out: string[] = [];
  let depth = 0, quote = "", cur = "";
  for (let i = open + 1; i < text.length; i++) {
    const c = text[i];
    if (quote) { cur += c; if (c === "\\") { cur += text[++i] ?? ""; continue; } if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; cur += c; continue; }
    if (c === "(" || c === "[" || c === "{") depth++;
    if (c === ")" || c === "]" || c === "}") { if (depth === 0) { if (cur.trim()) out.push(cur.trim()); return out; } depth--; }
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  return cur.trim() ? [...out, cur.trim()] : out;
}

/** A node's positional arguments: its `args`, else read from its preview or returned value. */
export const posArgs = (n: Node): string[] => {
  if (Array.isArray(n.args)) return (n.args as unknown[]).map(String);
  const t = typeof n.preview === "string" ? n.preview : typeof n.value === "string" ? n.value : "";
  return /^[\w.$]+\s*\(/.test(t.trim()) ? splitArgs(t.trim()).filter((a) => !/^\w+\s*=[^=]/.test(a)) : [];
};
export const strArgs = (n: Node): string[] => [
  ...posArgs(n),
  ...(Array.isArray(n.kwargs) ? (n.kwargs as Array<{ value?: unknown }>).map((k) => String(k.value ?? "")) : []),
  ...(Array.isArray(n.literals) ? (n.literals as unknown[]).map(String) : []),
];
export const keysOf = (n: Node): string[] => [
  ...(Array.isArray(n.argKeys) ? (n.argKeys as string[][]).flat() : []),
  ...(Array.isArray(n.kwargs) ? (n.kwargs as Array<{ name?: string }>).map((k) => String(k.name ?? "")) : []),
];

/** The same-function assignment that binds `name`, else the module one. */
export function bindingOf(nodes: Node[], name: string, fn: string): Node | null {
  const at = (scope: (n: Node) => boolean) => nodes.find((n) => n.type === "assignment" && (n.name === name || (Array.isArray(n.targets) && (n.targets as unknown[]).includes(name))) && scope(n));
  return (fn !== "module" ? at((n) => enclosingFn(n.id) === fn) : undefined) ?? at((n) => !n.parentId) ?? null;
}

/** What a class holds under `self.NAME`: its own assignment, when nothing sets it on the instance. */
function classConst(nodes: Node[], name: string, fn: string): Node | null {
  const cls = /^(.*\.class(?:@\d+)?)\//.exec(`${fn}/`)?.[1];
  const set = new RegExp(`^(self|cls|this)\\.${name.replace(/\$/g, "\\$")}$`);
  if (!cls || nodes.some((n) => n.type === "assignment" && [n.name, ...(Array.isArray(n.targets) ? n.targets : [])].some((t) => set.test(String(t))))) return null;
  const own = nodes.filter((n) => n.type === "assignment" && n.parentId === cls && n.name === name);
  return own.length === 1 ? own[0] : null;
}

/** The URL a name holds, followed through at most MAX_HOPS names. A name bound
 *  to two different things in the scope that binds it is not followed past the
 *  first hop, and a loopback DEFAULT proves nothing (it is where a program runs
 *  in development), so it is not read. */
function urlOfName(name: string, nodes: Node[], fn: string, hop = 1): Url | null {
  const dot = /^(?:self|cls|this)\.(.+)$/.exec(name);
  const b = dot ? classConst(nodes, dot[1], fn) : bindingOf(nodes, name, fn);
  const p = typeof b?.preview === "string" ? b.preview : "";
  const m = URL_RE.exec(p);
  if (m) return { scheme: m[1].toLowerCase(), host: m[2] };
  if (!b) return null;
  const scope = enclosingFn(b.id);
  const same = nodes.filter((n) => n.type === "assignment" && n.name === b.name && n.parentId === b.parentId && enclosingFn(n.id) === scope);
  if (new Set(same.map((n) => String(n.preview ?? ""))).size > 1) return null;
  for (const re of DEFAULTED) {
    const d = re.exec(p);
    if (d) { const u: Url = { scheme: d[2].toLowerCase(), host: d[3], defaultOf: d[1] }; return isLoopback(u) ? null : u; }
  }
  const next = hop < MAX_HOPS ? LEAD_NAME.exec(p)?.slice(1).find(Boolean) ?? null : null;
  return next && next !== name ? urlOfName(next, nodes, enclosingFn(b.id) === "module" && !dot ? "module" : fn, hop + 1) : null;
}

/** A call site, the one-hop bindings it reads (its receiver, its plain-name arguments), and the calls nested in it. */
export function expand(site: Node, nodes: Node[]): Node[] {
  const fn = enclosingFn(site.id);
  const out = [site];
  const callee = String(site.funcName ?? site.callTarget ?? "");
  const head = callee.includes(".") ? callee.split(".")[0] : null;
  const names = [...(head ? [head] : []), ...strArgs(site).map((a) => a.trim()).filter((a) => IDENT.test(a))];
  for (const nm of names) {
    const b = bindingOf(nodes, nm, fn);
    if (b && !out.includes(b)) out.push(b);
  }
  for (const n of nodes) if (n.id.startsWith(`${site.id}/`) && !out.includes(n)) out.push(n);
  return out;
}

/** The URL a node's call names: a literal argument, or a name it reads (urlOfName). */
export function urlAt(n: Node, nodes: Node[]): Url | null {
  const fn = enclosingFn(n.id);
  for (const a of strArgs(n)) {
    const m = URL_RE.exec(a);
    if (m) return { scheme: m[1].toLowerCase(), host: m[2] };
    const nm = a.trim();
    const lead = IDENT.test(nm) ? nm : LEAD_NAME.exec(a)?.slice(1).find(Boolean) ?? null;
    if (!lead) continue;
    const u = urlOfName(lead, nodes, fn);
    if (u) return u;
  }
  return null;
}

const where = (file: string, n: Node) => `${file}:${n.line ?? 0}`;
const firstUrl = (nodes: Node[], all: Node[]) => {
  for (const n of nodes) { const u = urlAt(n, all); if (u) return { u, node: n }; }
  return null;
};

/** The argument a caller passes for parameter `i` (`name`): by keyword, else by position. */
function argAt(call: Node, i: number, name: string): string | null {
  const kw = Array.isArray(call.kwargs) ? (call.kwargs as Array<{ name?: string; value?: unknown }>).find((k) => k.name === name) : undefined;
  if (kw) return String(kw.value ?? "");
  return posArgs(call)[i] ?? null;
}

/** A funnel's items: the URL is parameter `i` of the function the call sits in; read it at each caller. */
function funnelItems(file: string, site: Node, nodes: Node[], all: Node[], ctx: UrlInputs): Item[] | null {
  const fn = enclosingFn(site.id);
  if (fn === "module" || !ctx.callersOf) return null;
  const def = all.find((n) => n.id === fn);
  if (!def || !Array.isArray(def.params)) return null;
  const params = (def.params as unknown[]).map((p) => String(p).split(/[=:]/)[0].replace(/^[*.\s]+/, "").trim());
  let i = -1, name = "";
  for (const n of nodes) {
    const a = posArgs(n)[0]?.trim() ?? "";
    const inner = /^new\s+URL\(\s*([A-Za-z_$][\w$]*)/.exec(a)?.[1];
    for (const c of [a, inner]) if (c && IDENT.test(c) && params.includes(c)) { i = params.indexOf(c); name = c; break; }
    if (i >= 0) break;
  }
  if (i < 0) return null;
  const shift = params[0] === "self" || params[0] === "cls" ? 1 : 0;
  const callers = ctx.callersOf(file, fn);
  if (!callers.length) return null;
  const out: Item[] = [];
  for (const c of callers.slice(0, 40)) {
    const call = ctx.nodeAt(c.file, c.nodeId);
    if (!call) continue;
    const callAll = ctx.fileNodes(c.file) ?? [];
    const arg = argAt(call, i - shift, name);
    const synth: Node = { id: call.id, type: "call", line: call.line, args: arg ? [arg] : [] };
    const cn = [synth, ...expand(synth, callAll).slice(1)];
    const hit = arg ? firstUrl(cn, callAll) : null;
    out.push({ file: c.file, at: `${where(c.file, call)} (through ${String(def.name ?? fn)})`, key: `${c.file}|${hit?.node.id ?? call.id}`, nodes: [...nodes, ...cn, call], url: hit?.u ?? null, via: String(def.name ?? "") });
  }
  return out.length ? out : null;
}

/** The items of an edge's call sites, one per request. */
export function readItems(sites: ReadonlyArray<{ file: string; nodeId: string }>, ctx: UrlInputs): Item[] {
  const out = new Map<string, Item>();
  for (const s of sites) {
    const site = ctx.nodeAt(s.file, s.nodeId);
    if (!site) continue;
    const all = ctx.fileNodes(s.file) ?? [];
    const nodes = expand(site, all);
    const hit = firstUrl(nodes, all);
    const effect = nodes.find((n) => typeof n.effectKind === "string") ?? site;
    const these = hit
      ? [{ file: s.file, at: where(s.file, site), key: `${s.file}|${hit.node.id}`, nodes, url: hit.u }]
      : funnelItems(s.file, site, nodes, all, ctx) ?? [{ file: s.file, at: where(s.file, site), key: `${s.file}|${effect.id}`, nodes, url: null }];
    for (const it of these) {
      const had = out.get(it.key);
      if (had) had.nodes = [...had.nodes, ...it.nodes.filter((n) => !had.nodes.includes(n))];
      else out.set(it.key, it);
    }
  }
  return [...out.values()];
}

/** The destinations an edge's sites go to, each with the sites that go there. */
export function siteDestinations(sites: ReadonlyArray<{ file: string; nodeId: string }>, ctx: UrlInputs): Map<string, Array<{ file: string; nodeId: string }>> {
  const out = new Map<string, Array<{ file: string; nodeId: string }>>();
  for (const s of sites) for (const it of readItems([s], ctx)) {
    const d = destOf(it.url);
    const list = out.get(d) ?? out.set(d, []).get(d)!;
    if (!list.some((x) => x.file === s.file && x.nodeId === s.nodeId)) list.push(s);
  }
  return out;
}
