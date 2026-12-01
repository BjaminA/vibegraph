// A NEXT.JS APP IS A SERVER (2026-10-28, a field review: a Next app with 34
// API routes was missing from the exposure table, because its handlers are
// exported functions in `app/**/route.ts`, not `app.get(…)` calls before a
// `.listen()`). Each Next app becomes one Listener (listeners.ts' shape, so
// exposure.ts reads it unchanged):
//   - its ROUTES: every exported GET/POST/… of `app/**/route.ts` (the path
//     from the folders: `[cn]` → `:cn`, `[...x]` → `*`, `(group)` dropped) and
//     the default export of `pages/api/**`;
//   - each route's GUARD: a call in its handler that checks an identity (the
//     shared GUARD_NAME, or an identity-checking name: `requireSignedCaller`,
//     `verifyCredential`, `requestIdentity`, a stated guard), or, weaker, a
//     rate limit alone (`apiRateLimit`), said apart;
//   - where it BINDS: `next start`'s own default (every interface, port 3000)
//     unless the app's package.json start script passes `-H` / `-p` or sets
//     `PORT=` (a process manager's file is not read);
//   - what its threads REACH.
// Said, not decided: a guard is recognised by name or by what it does
// (gate_behaviour.ts: the handler refuses on its result), not proved to
// reject, and a `middleware.ts` matcher is not read.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GUARD_NAME, gateLabel, type Listener, type ListenerEnv } from "./listeners.ts";
import { gateIn, type GateContext } from "./gate_behaviour.ts";

const ROUTE_FILE = /^(?:(.*?)\/)?app\/((?:[^/]+\/)*)route\.(?:ts|tsx|js|mjs)$/;
const PAGES_API = /^(?:(.*?)\/)?pages\/(api\/(?:[^/]+\/)*[^/]+?)\.(?:ts|tsx|js|mjs)$/;
const HANDLER = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/;
/** names that check who is calling, beyond the shared table */
const IDENTITY = /^(require|verify|assert)(Signed|Auth|Identity|User|Session|Token|Jwt|Bearer|Caller|Writer|Email|Proof|Signature|Credential|Admin|Owner)\w*$|^\w*(Identity|Authenticated)$|^getServerSession$|^auth$/;
const RATE_LIMIT = /rate_?limit|limiter$|throttle/i;
const PRIVILEGED = new Set(["db", "subprocess", "fs", "http"]);
const NEXT_DEFAULT = "nextjs.org/docs/app/api-reference/cli/next (next start: --hostname defaults to 0.0.0.0, --port to 3000)";

interface Node { id: string; type: string; name?: string; line?: number; parentId?: string | null; isExported?: boolean; isDefaultExport?: boolean; funcName?: string; callTarget?: string; effectKind?: string }
const lastOf = (c: string) => c.split(".").pop() ?? c;

/** `app/api/company/[cn]/route.ts` → `/api/company/:cn` */
export function nextRoutePath(segments: string): string {
  const parts = segments.split("/").filter(Boolean)
    .filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith("@"))
    .map((s) => (/^\[\[?\.\.\./.test(s) ? "*" : /^\[(.+)\]$/.test(s) ? `:${s.slice(1, -1)}` : s));
  return `/${parts.join("/")}`;
}

/** The host and port `next start` is given in the app's package.json, if any. */
function startArgs(root: string | undefined, appRoot: string): { host?: string; port?: string; from?: string } {
  if (!root) return {};
  const p = join(root, appRoot, "package.json");
  if (!existsSync(p)) return {};
  let scripts: Record<string, string> = {};
  try { scripts = JSON.parse(readFileSync(p, "utf-8")).scripts ?? {}; } catch { return {}; }
  const start = scripts.start && /\bnext\s+start\b/.test(scripts.start) ? scripts.start : Object.values(scripts).find((s) => /\bnext\s+start\b/.test(s));
  if (!start) return {};
  return {
    host: /(?:-H|--hostname)[ =](\S+)/.exec(start)?.[1],
    port: /(?:-p|--port)[ =](\S+)/.exec(start)?.[1] ?? /\bPORT=(\d+)/.exec(start)?.[1],
    from: `${appRoot ? `${appRoot}/` : ""}package.json: \`${start.slice(0, 80)}\``,
  };
}

/** `gates` (2026-10-29): a gate recognised by what it does (gate_behaviour.ts),
 *  when no name says so; `identity`: the process each app is (process_identity.ts) */
/** A call whose NAME says it checks who is calling: the shared table, this
 *  file's identity names, or a gate the project stated. */
export function namedGuard(callee: string, extra: ReadonlySet<string>): boolean {
  const n = lastOf(callee.replace(/^await\s+/, ""));
  return GUARD_NAME.test(n) || GUARD_NAME.test(callee) || IDENTITY.test(n) || extra.has(n) || extra.has(callee);
}

export function nextServers(env: ListenerEnv, opts: { guards?: Iterable<string>; root?: string; gates?: GateContext; identity?: (file: string, framework: string) => Listener["process"] } = {}): Listener[] {
  const extra = new Set(opts.guards ?? []);
  const guardKind = (callee: string): "identity" | "rate-limit" | null => {
    if (namedGuard(callee, extra)) return "identity";
    return RATE_LIMIT.test(lastOf(callee)) ? "rate-limit" : null;
  };
  const apps = new Map<string, { files: string[]; routes: Listener["routes"]; first: { file: string; line: number | null; nodeId: string } | null }>();
  for (const [file, ir] of Object.entries(env.files)) {
    if (ir.language !== "jsts") continue;
    const r = ROUTE_FILE.exec(file), pa = r ? null : PAGES_API.exec(file);
    if (!r && !pa) continue;
    const appRoot = (r ?? pa)![1] ?? "";
    const path = r ? nextRoutePath(r[2]) : `/${pa![2].replace(/\/index$/, "")}`.replace(/\[\[?\.\.\.[^\]]+\]\]?/g, "*").replace(/\[([^\]]+)\]/g, ":$1");
    const nodes = (ir.nodes ?? []) as Node[];
    const handlers = nodes.filter((n) => n.type === "function_def" && !n.parentId && (r ? n.isExported && HANDLER.test(n.name ?? "") : n.isDefaultExport));
    if (!handlers.length) continue;
    const app = apps.get(appRoot) ?? apps.set(appRoot, { files: [], routes: [], first: null }).get(appRoot)!;
    app.files.push(file);
    for (const h of handlers) {
      const body = nodes.filter((n) => n.id.startsWith(`${h.id}/`));
      const kinds = body.map((n) => ({ c: (n.funcName ?? n.callTarget ?? "").replace(/^await\s+/, ""), n })).map((x) => ({ ...x, k: x.c ? guardKind(x.c) : null }));
      const id = kinds.find((x) => x.k === "identity");
      const limit = kinds.find((x) => x.k === "rate-limit");
      const gate = !id && opts.gates ? gateIn(body as never, file, opts.gates) : null;
      const by = id ? id.c : gate ? gateLabel(gate) : limit ? `rate limit only: ${limit.c}` : undefined;
      app.routes.push({ method: r ? h.name! : "ANY", path, line: h.line ?? null, guarded: !!id || !!gate, ...(by ? { by } : {}) });
      app.first ??= { file, line: h.line ?? null, nodeId: h.id };
    }
  }
  const out: Listener[] = [];
  const effects = new Map<string, Map<string, string>>();
  const effectAt = (f: string, id: string) => {
    let m = effects.get(f);
    if (!m) { m = new Map(((env.files[f]?.nodes ?? []) as Node[]).filter((x) => x.effectKind).map((x) => [x.id, x.effectKind!])); effects.set(f, m); }
    return m.get(id);
  };
  for (const [appRoot, app] of apps) {
    if (!app.first) continue;
    const s = startArgs(opts.root, appRoot);
    const host = s.host ? { values: [{ value: s.host, from: s.from! }], names: [] } : { values: [{ value: "0.0.0.0", from: `next start's default (${NEXT_DEFAULT})` }], names: [], frameworkDefault: "0.0.0.0" };
    const port = { values: [{ value: s.port ?? "3000", from: s.port ? s.from! : "next start's default" }], names: [] };
    const reaches = new Set<string>();
    for (const t of env.threads ?? []) {
      if (!(t.filesReached ?? []).some((f) => app.files.includes(f))) continue;
      for (const st of t.nodes ?? []) {
        if (!st.irNodeId) continue;
        for (const f of st.file ? [st.file] : t.filesReached ?? []) {
          const k = effectAt(f, st.irNodeId);
          if (k && PRIVILEGED.has(k)) { reaches.add(k); break; }
        }
      }
    }
    const routes = app.routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
    const exposure = /^(127\.|localhost$|::1$)/.test(host.values[0].value) ? "loopback" : /^(0\.0\.0\.0|::)$/.test(host.values[0].value) ? "all-interfaces" : "specific";
    const proc = opts.identity?.(app.first.file, "next");
    out.push({
      ...app.first, framework: "next", host, port, exposure, ...(proc ? { process: proc } : {}),
      middleware: existsSync(join(opts.root ?? "/nonexistent", appRoot, "middleware.ts")) ? [{ text: `${appRoot ? `${appRoot}/` : ""}middleware.ts (its matcher is not read)`, line: null, guard: false }] : [],
      routes,
      guarded: routes.every((x) => x.guarded) ? "all" : routes.some((x) => x.guarded) ? "some" : "none",
      cors: "none", mcpTransport: false, reaches: [...reaches].sort(),
    });
  }
  return out;
}

/** The census a person reads: verified / rate limit only / neither. */
export function nextCensus(l: Listener): { identity: number; rateLimitOnly: number; neither: number } {
  return {
    identity: l.routes.filter((r) => r.guarded).length,
    rateLimitOnly: l.routes.filter((r) => !r.guarded && r.by?.startsWith("rate limit only")).length,
    neither: l.routes.filter((r) => !r.guarded && !r.by).length,
  };
}
