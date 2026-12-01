// WHERE A REQUEST GOES, READ FROM THE RECORD BESIDE THE CALL (2026-10-28, from a
// field review: the services list found 4 services in a project that talks to
// a dozen, because it read only a call the parser stamped as http, and only a
// constant in the same file). Here:
//   - a project HTTP FUNNEL is a function whose own body makes a request whose
//     URL is one of its parameters (`fetchWithApiKey(url)` → `fetch(url, …)`);
//     each call to it is a request, its URL at that parameter;
//   - a URL is followed through locals (`url = \`${BASE}/x\``), three deep, and
//     into the module that exports a constant it names (`import { BASE }`);
//   - a request made through an injected fetch (`fetchImpl = fetch`), an HTTP/2
//     session (`http2.connect(url)`) or undici is a request too.
// Each host is kept with the call it came from, as service_inventory.ts does.

import type { ImportEdge } from "./import_graph.ts";

interface IrNode { id: string; type: string; name?: string; line?: number; parentId?: string | null; funcName?: string; callTarget?: string; args?: string[]; preview?: string; effectKind?: string | null; params?: string[]; literals?: string[]; module?: string; names?: string[] }
interface IrLike { language?: string; nodes?: IrNode[] }

const URL_RE = /\bhttps?:\/\/([A-Za-z0-9.-]+\.[A-Za-z]{2,})(?::\d+)?/g;
const IDENT = /[A-Za-z_$][\w$]*/g;
const OTHER_HTTP = /^(http2\.connect|undici\.(request|fetch|stream|pipeline)|request|fetch)$/;
const callee = (n: IrNode) => n.funcName ?? n.callTarget ?? "";
const last = (s: string) => s.split(".").pop() ?? s;
const paramName = (p: string) => p.replace(/^\.\.\./, "").split(/[=:?]/)[0].trim();

/** Functions whose body requests one of their own parameters: name → that parameter's index. */
export function httpFunnels(files: Record<string, IrLike>): Map<string, number> {
  const out = new Map<string, number>();
  for (const ir of Object.values(files)) {
    const nodes = ir.nodes ?? [];
    for (const def of nodes.filter((x) => x.type === "function_def" && x.name && (x.params ?? []).length)) {
      const params = (def.params ?? []).map(paramName);
      for (const x of nodes) {
        if (!x.id.startsWith(`${def.id}/`) || x.effectKind !== "http") continue;
        const a0 = (x.args ?? [])[0] ?? "";
        const i = params.findIndex((p) => p && new RegExp(`(^|[^\\w$.])${p.replace(/\$/g, "\\$")}([^\\w$]|$)`).test(a0));
        if (i >= 0 && !out.has(def.name!)) { out.set(def.name!, i); break; }
      }
    }
  }
  return out;
}

export interface HostReader {
  /** the hosts a request names, through locals, imported constants and funnels */
  hostsOf(file: string, n: IrNode): Array<{ host: string; url: string }>;
  /** is this node a request: stamped http, a funnel call, an injected fetch, http2 or undici */
  isRequest(file: string, n: IrNode): boolean;
  /** the argument a request's URL is in */
  urlArg(n: IrNode): string | undefined;
}

export function hostReader(files: Record<string, IrLike>, edges: readonly ImportEdge[]): HostReader {
  const funnels = httpFunnels(files);
  const to = new Map<string, string>();
  for (const e of edges) if (e.to) to.set(`${e.from}|${e.spec}`, e.to);
  const byIdOf = new Map<string, Map<string, IrNode>>();
  const byId = (file: string) => byIdOf.get(file) ?? byIdOf.set(file, new Map((files[file]?.nodes ?? []).map((n) => [n.id, n]))).get(file)!;
  const fnOf = (file: string, n: IrNode): IrNode | null => { let p = n.parentId ? byId(file).get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId(file).get(p.parentId) : undefined; return p ?? null; };
  /** a name bound in the function, else at module level, else exported by a module the file imports */
  const textOf = (file: string, name: string, fn: IrNode | null, depth: number): { file: string; text: string } | null => {
    const nodes = files[file]?.nodes ?? [];
    const binds = nodes.filter((x) => x.type === "assignment" && x.name === name);
    const b = binds.find((x) => fn && x.id.startsWith(`${fn.id}/`)) ?? binds.find((x) => !x.parentId);
    if (b) return { file, text: [b.preview ?? "", ...(b.args ?? []), ...(b.literals ?? [])].join(" ") };
    if (depth <= 0) return null;
    const imp = nodes.find((x) => x.type === "import_from" && (x.names ?? []).some((nm) => nm.split(" as ").pop()!.trim() === name));
    const target = imp?.module ? to.get(`${file}|${imp.module}`) : undefined;
    if (!target) return null;
    const exported = (imp!.names ?? []).find((nm) => nm.split(" as ").pop()!.trim() === name)!.split(" as ")[0].trim();
    return textOf(target, exported, null, 0);
  };
  const hostsIn = (file: string, text: string, fn: IrNode | null, depth: number, seen: Set<string>, out: Map<string, string>) => {
    for (const m of text.matchAll(URL_RE)) out.set(m[1].toLowerCase(), m[0]);
    if (depth <= 0) return;
    for (const id of new Set(text.match(IDENT) ?? [])) {
      const k = `${file}|${id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const v = textOf(file, id, fn, 1);
      if (v) hostsIn(v.file, v.text, v.file === file ? fn : null, depth - 1, seen, out);
    }
  };
  const injected = (file: string, n: IrNode) => {
    const head = callee(n).split(".")[0];
    const fn = fnOf(file, n);
    return !!fn && (fn.params ?? []).some((p) => paramName(p) === head && /=\s*(globalThis\.)?fetch\b|typeof\s+fetch/.test(p));
  };
  const imported = (file: string, mod: RegExp) => (files[file]?.nodes ?? []).some((x) => (x.type === "import_from" || x.type === "import") && mod.test(x.module ?? ""));
  return {
    isRequest(file, n) {
      if (n.effectKind === "http") return true;
      const c = callee(n);
      if (!c) return false;
      // a bare call only: `map.get(k)` is not a funnel named `get`
      if (funnels.has(c) && (n.type === "call" || n.type === "assignment" || n.type === "return_stmt")) return true;
      if (injected(file, n)) return true;
      return OTHER_HTTP.test(c) && /^(http2|undici|request)/.test(c) && imported(file, /^(node:)?http2$|^undici$/);
    },
    urlArg(n) {
      const f = funnels.get(callee(n));
      return (n.args ?? [])[f ?? 0];
    },
    hostsOf(file, n) {
      const out = new Map<string, string>();
      const f = funnels.get(callee(n));
      const text = f !== undefined ? (n.args ?? [])[f] ?? "" : [...(n.args ?? []), n.preview ?? ""].join(" ");
      hostsIn(file, text, fnOf(file, n), 3, new Set(), out);
      return [...out].map(([host, url]) => ({ host, url }));
    },
  };
}
