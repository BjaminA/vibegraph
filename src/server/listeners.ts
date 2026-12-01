// WHO CAN REACH A LISTENER, AND WHAT GUARDS IT (2026-10-23, from a field
// review: an MCP server's HTTP transport defaulted to every interface, opened
// CORS to any origin and had no authentication, while VibeGraph recorded only
// that the process "listens").
//
// For each server a program starts, from the IR:
//   - WHERE it binds: the host and port at its listen call, followed one hop
//     to a constant and through the configuration resolver (src/shared/
//     bindings.ts) to every value the code and the deploys give; when no
//     host is given, the framework's own default (FRAMEWORK_HOST, sourced);
//   - WHAT runs before its handlers: the middleware it mounts, in order, and
//     which of them is an authentication guard or opens CORS;
//   - its ROUTES, each guarded or not (a guard in its handler list, a global
//     guard mounted before it, or a guard called in its handler's body);
//   - what its file's threads REACH (a database, a subprocess, the
//     filesystem, the network).
// A guard is recognised by name (GUARD_NAME), by a ratified spec's operation
// that `guards: ["auth"]`, or by a stated rule naming it (a calls-through
// rule's `through`): what the project said its gate is.

import type { Binding } from "../shared/bindings.ts";
import { envNamesIn } from "../shared/bindings.ts";
import { gateIn, type GateContext } from "./gate_behaviour.ts";

/** How a route's behavioural gate reads in a report (next_server.ts uses it too) */
export const gateLabel = (g: { callee: string; how: string; via?: string; definedAt?: string }) => `${g.callee} (by what it does: ${g.how}${g.via ? `; through ${g.via}(), a function in the same file` : ""}${g.definedAt ? `; defined at ${g.definedAt}` : ""})`;

interface Node { id: string; type: string; line?: number; endLine?: number; parentId?: string | null; name?: string; funcName?: string; callTarget?: string; args?: string[]; argKeys?: Array<string[] | null> | null; preview?: string; module?: string; names?: string[]; decorators?: string[]; callbackParams?: unknown[]; effectKind?: string; chainHead?: { callee: string; args: string[] }; params?: string[]; condition?: string }
interface ThreadLike { entryPointId?: string | null; filesReached?: string[]; nodes?: Array<{ kind?: string; file?: string | null; irNodeId?: string | null; label?: string }> }
export interface ListenerEnv { files: Record<string, { language?: string; nodes?: Node[] }>; threads?: ThreadLike[] }

// 2026-10-30: "public" = served on the internet by its platform (an edge or
// serverless handler); "triggered" = served by whatever triggers it (edge_servers.ts)
export type Exposure = "loopback" | "all-interfaces" | "specific" | "depends" | "unknown" | "public" | "triggered";
export interface ListenerValue { value: string; from: string }
export interface Listener {
  file: string; line: number | null; nodeId: string;
  framework: string;
  host: { values: ListenerValue[]; names: string[]; frameworkDefault?: string };
  port: { values: ListenerValue[]; names: string[] };
  exposure: Exposure;
  middleware: Array<{ text: string; line: number | null; guard: boolean; cors?: "any-origin" | "restricted" }>;
  routes: Array<{ method: string; path: string; line: number | null; guarded: boolean; by?: string }>;
  guarded: "all" | "some" | "none" | "no-routes";
  cors: "any-origin" | "restricted" | "none";
  /** an MCP HTTP transport served here */
  mcpTransport: boolean;
  reaches: string[];
  /** 2026-10-28: its file imports what is not in the tree (missing_imports.ts) */
  cannotStart?: string;
  /** 2026-10-29: the process it is, named as the architecture names it (process_identity.ts) */
  process?: { id: string; label: string; source: "stated" | "derived" };
}

/** What a server binds when no host is given (each from its documentation). */
const FRAMEWORK_HOST: Record<string, { host: string; source: string }> = {
  express: { host: "0.0.0.0", source: "Node's server.listen(): an omitted host means every interface (nodejs.org/api/net.html#serverlisten)" },
  "node-http": { host: "0.0.0.0", source: "nodejs.org/api/net.html#serverlisten" },
  hono: { host: "0.0.0.0", source: "@hono/node-server serve(): hostname defaults to every interface" },
  bun: { host: "0.0.0.0", source: "bun.sh/docs/api/http (hostname defaults to 0.0.0.0)" },
  fastify: { host: "127.0.0.1", source: "fastify.dev/docs/latest/Reference/Server/#listen (host defaults to localhost)" },
  flask: { host: "127.0.0.1", source: "flask.palletsprojects.com Flask.run (host defaults to 127.0.0.1)" },
  uvicorn: { host: "127.0.0.1", source: "uvicorn.org/settings (--host defaults to 127.0.0.1)" },
  aiohttp: { host: "0.0.0.0", source: "docs.aiohttp.org web.run_app (host defaults to 0.0.0.0)" },
  "http.server": { host: "0.0.0.0", source: "docs.python.org/3/library/http.server.html (an empty host is every interface)" },
  fastmcp: { host: "127.0.0.1", source: "gofastmcp.com/deployment/running-server (host defaults to 127.0.0.1)" },
};

/** Authentication by name: a middleware, a decorator or a call that checks who is calling. */
export const GUARD_NAME = /^(require_?auth\w*|requireBearerAuth|authenticate\w*|is_?authenticated|ensure_?(authenticated|logged_?in)|verify_?(token|jwt|session)|check_?jwt|jwt_?check|jwt_?required|express_?jwt|auth_?middleware|with_?auth|require_?(user|session|login)|basic_?auth|api_?key_?auth|clerk_?middleware|passport\.authenticate|login_required|auth_required|requires_auth|token_required|permission_required|is_?authori[sz]ed|authori[sz]e\w*)$/i;
const CORS_ANY = /\bcors\s*\(\s*\)|\bcors\s*\(\s*\{[^}]*origin\s*:\s*(["']\*["']|true)\b|Access-Control-Allow-Origin["']?\s*,\s*["']\*["']/;
const CORS_ANY_PY = /\bCORS\s*\(\s*\w+\s*\)|\bCORSMiddleware\b[^)]*allow_origins\s*=\s*\[\s*["']\*["']/;
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|localhost|::1|\[::1\])$/i;
/** a Python server class constructed with its (host, port) */
const SERVER_CTOR = /^((http\.server|socketserver)\.)?(HTTPServer|ThreadingHTTPServer|TCPServer|ThreadingTCPServer)$/;
const ALL = /^(0\.0\.0\.0|::|\[::\]|\*|)$/;
const VERBS = /\.(get|post|put|patch|delete|all|options|head)$/;
const PRIVILEGED = new Set(["db", "subprocess", "fs", "http"]);

const lastOf = (s: string) => s.replace(/^await\s+/, "").split(/[.(]/).filter(Boolean).pop() ?? s;
const ident = (s: string) => /^\s*([A-Za-z_$][\w$.]*)\s*$/.exec(s)?.[1] ?? null;
const lit = (s: string) => /^\s*["'`]([^"'`$]*)["'`]\s*$/.exec(s)?.[1] ?? /^\s*(\d{2,5})\s*$/.exec(s)?.[1] ?? null;

function isGuard(text: string, extra: ReadonlySet<string>): string | null {
  const t = text.trim();
  const call = /^([A-Za-z_$][\w$.]*)\s*(\(|$)/.exec(t)?.[1];
  if (!call) return null;
  return GUARD_NAME.test(lastOf(call)) || GUARD_NAME.test(call) || extra.has(lastOf(call)) || extra.has(call) ? call : null;
}

const enclosingFn = (nodes: Node[], at: Node | undefined): Node | undefined => {
  const byId = new Map(nodes.map((x) => [x.id, x]));
  let p = at?.parentId ? byId.get(at.parentId) : undefined;
  while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined;
  return p;
};

/** 2026-11-03 (M-DECLARED.5, a field review: a server bound `--host`, whose
 *  argparse default is 127.0.0.1, was reported as an unknown exposure): the
 *  value a command-line option or a parameter defaults to. `args.host` where
 *  `args = p.parse_args()` and `p.add_argument("--host", default=…)`; a
 *  parameter of the listening function (`def serve(host="127.0.0.1")`), or the
 *  click option that fills it. */
function optionDefault(id: string, nodes: Node[], at: Node | undefined): { value: string; at: string } | null {
  const dot = id.indexOf(".");
  if (dot > 0) {
    const head = id.slice(0, dot), attr = id.slice(dot + 1);
    if (attr.includes(".") || !nodes.some((x) => x.type === "assignment" && x.name === head && /(^|\.)parse(_known)?_args$/.test(x.callTarget ?? ""))) return null;
    const opt = nodes.find((x) => /(^|\.)add_argument$/.test(x.funcName ?? x.callTarget ?? "") && (x.args ?? []).some((a, i) => !(x.argKeys?.[i]?.length) && lit(a)?.replace(/^-+/, "").replace(/-/g, "_") === attr));
    const i = opt ? (opt.argKeys ?? []).findIndex((k) => k?.length === 1 && k[0] === "default") : -1;
    const v = i >= 0 ? lit(opt!.args?.[i] ?? "") : null;
    return v !== null ? { value: v, at: `the --${attr.replace(/_/g, "-")} option's default (line ${opt!.line ?? "?"})` } : null;
  }
  const fn = enclosingFn(nodes, at);
  const param = (fn?.params ?? []).find((x) => x.split(/[:=]/)[0].trim().replace(/^\*+/, "") === id);
  const dv = param ? lit(/=\s*(.+)$/.exec(param)?.[1] ?? "") : null;
  if (dv !== null) return { value: dv, at: `${id}'s default (line ${fn?.line ?? "?"})` };
  const click = (fn?.decorators ?? []).find((d) => /\.option\(/.test(d) && d.includes(`"--${id.replace(/_/g, "-")}"`));
  const cv = click ? lit(/default\s*=\s*(["'][^"']*["']|\d+)/.exec(click)?.[1] ?? "") : null;
  return cv !== null ? { value: cv, at: `the --${id.replace(/_/g, "-")} option's default (line ${fn?.line ?? "?"})` } : null;
}

/** 2026-11-03 (M-DECLARED.5): a guard that works by REFUSAL: before the listen,
 *  in the same function, `if <host> not in <loopback>:` / `!= "127.0.0.1"`
 *  whose body raises, returns or exits. Then only loopback can bind. The line, or null. */
function refusalGuard(nodes: Node[], listen: Node, hostExpr: string): number | null {
  const fn = enclosingFn(nodes, listen);
  const word = new RegExp(`(^|[^\\w.])${hostExpr.trim().replace(/[.$]/g, "\\$&")}([^\\w]|$)`);
  const loopbackName = (name: string) => nodes.some((x) => x.type === "assignment" && x.name === name && /["'](127\.0\.0\.1|localhost|::1)["']/.test(x.preview ?? ""));
  for (const x of nodes) {
    if (x.type !== "if_stmt" || !x.condition || (x.line ?? 0) >= (listen.line ?? 0) || enclosingFn(nodes, x)?.id !== fn?.id || !word.test(x.condition)) continue;
    const c = x.condition;
    const rhs = /\bnot\s+in\s+(.+)$/.exec(c)?.[1] ?? /!=\s*(.+)$/.exec(c)?.[1];
    if (!rhs) continue;
    const loop = /["'](127\.0\.0\.1|localhost|::1)["']/.test(rhs) || loopbackName(rhs.trim());
    const stops = nodes.some((y) => y.parentId === x.id && (y.type === "raise_stmt" || y.type === "return_stmt" || /(^|\.)(exit|_exit|error|abort)$/.test(y.funcName ?? y.callTarget ?? "")));
    if (loop && stops) return x.line ?? null;
  }
  return null;
}

/** An argument's values: a literal, a constant one hop away, a configured name. */
function valuesOf(text: string | undefined, nodes: Node[], bindings: ReadonlyMap<string, Binding> | undefined, file: string, at?: Node): { values: ListenerValue[]; names: string[] } {
  if (!text) return { values: [], names: [] };
  const direct = lit(text);
  if (direct !== null) return { values: [{ value: direct, from: `${file} (written at the call)` }], names: [] };
  let expr = text;
  const id = ident(text);
  if (id) {
    const bound = nodes.find((x) => x.type === "assignment" && x.name === id);
    if (bound) {
      const v = lit(bound.preview ?? "");
      if (v !== null) return { values: [{ value: v, from: `${file}:${bound.line ?? "?"}` }], names: [] };
      expr = bound.preview ?? "";
    } else {
      const d = optionDefault(id, nodes, at);
      if (d) return { values: [{ value: d.value, from: `${file}: ${d.at}` }], names: [] };
    }
  }
  const names = envNamesIn(expr);
  const values: ListenerValue[] = [];
  for (const n of names) for (const v of bindings?.get(n)?.values ?? []) if (!v.documents) values.push({ value: v.value, from: `${v.via === "code-default" ? "the code's default" : v.into ? `written into ${v.into}` : v.via} at ${v.at}` });
  return { values, names };
}

function exposureOf(values: ListenerValue[], names: string[]): Exposure {
  if (!values.length) return names.length ? "unknown" : "unknown";
  const kinds = new Set(values.map((v) => (LOOPBACK.test(v.value) ? "loop" : ALL.test(v.value) ? "all" : "specific")));
  if (kinds.size > 1) return "depends";
  return kinds.has("loop") ? "loopback" : kinds.has("all") ? "all-interfaces" : "specific";
}

/** Which framework an app object comes from, read off the file's imports. */
function frameworkOf(nodes: Node[], lang: string): string {
  const mods = nodes.filter((n) => n.type === "import_from" || n.type === "import").flatMap((n) => [n.module ?? "", ...(n.names ?? []).map((x) => String(x).split(" as ")[0].trim())]);
  const has = (m: string) => mods.some((x) => x === m || x.startsWith(`${m}/`) || x.startsWith(`${m}.`));
  if (lang === "python") return has("fastmcp") || has("mcp") ? "fastmcp" : has("flask") ? "flask" : has("aiohttp") ? "aiohttp" : has("uvicorn") ? "uvicorn" : has("http") ? "http.server" : "python";
  // 2026-10-28: no server module imported is no framework, not "node-http"
  // (a local `listen()` adding a window event listener was a server on every interface)
  return has("express") ? "express" : has("fastify") ? "fastify" : has("hono") || has("@hono/node-server") ? "hono" : has("http") || has("node:http") || has("https") || has("node:https") || has("net") || has("node:net") ? "node-http" : "";
}

/** A receiver the file binds to a server: `http.createServer(…)`, `express()`, `new Server(…)`. */
const SERVER_MADE = /\bcreateServer\s*\(|\bexpress\s*\(\s*\)|\bnew\s+\w*Server\s*\(|\bfastify\s*\(|\bnew\s+Hono\s*\(/;
function boundToServer(nodes: Node[], receiver: string): boolean {
  const root = receiver.split(".")[0];
  return nodes.some((x) => x.type === "assignment" && x.name === root && SERVER_MADE.test(`${x.preview ?? ""} ${x.callTarget ?? ""}(`));
}

/** Every server a program in the project starts, with what guards it. */
export function findListeners(env: ListenerEnv, opts: { bindings?: ReadonlyMap<string, Binding>; guards?: Iterable<string>; gates?: GateContext; identity?: (file: string, framework: string) => Listener["process"] } = {}): Listener[] {
  const extra = new Set(opts.guards ?? []);
  const out: Listener[] = [];
  const effects = new Map<string, Map<string, string>>();
  const effectAt = (file: string, id: string): string | undefined => {
    let m = effects.get(file);
    if (!m) { m = new Map((env.files[file]?.nodes ?? []).filter((x) => x.effectKind).map((x) => [x.id, x.effectKind!])); effects.set(file, m); }
    return m.get(id);
  };
  for (const [file, ir] of Object.entries(env.files)) {
    const lang = ir.language ?? "";
    if (lang !== "jsts" && lang !== "python") continue;
    const nodes = ir.nodes ?? [];
    const framework = frameworkOf(nodes, lang);
    for (const n of nodes) {
      const callee = (n.funcName ?? n.callTarget ?? "").replace(/^await\s+/, "");
      const args = n.args ?? [];
      let host: string | undefined, port: string | undefined, fw = framework, app: string | null = null;
      if (lang === "jsts" && /(^|\.)listen$/.test(callee) && n.type !== "function_def") {
        app = callee.slice(0, callee.lastIndexOf(".")) || null;
        // a server is `<receiver>.listen`, from a server module or a receiver made a server here
        if (!app) continue;
        if (!fw && !boundToServer(nodes, app)) continue;
        if (!fw) fw = "node-http";
        const obj = /^\s*\{/.test(args[0] ?? "") ? args[0] : null;
        port = obj ? /\bport\s*:\s*([^,}]+)/.exec(obj)?.[1] : args[0];
        host = obj ? /\bhost(?:name)?\s*:\s*([^,}]+)/.exec(obj)?.[1] : args[1] && !/^\s*(\(|async\b|function\b|\(\)\s*=>)/.test(args[1]) ? args[1] : undefined;
      } else if (lang === "jsts" && /^(Bun\.serve|serve)$/.test(callee) && /^\s*\{/.test(args[0] ?? "") && /\bport\s*:/.test(args[0] ?? "")) {
        fw = callee === "Bun.serve" ? "bun" : "hono";
        port = /\bport\s*:\s*([^,}]+)/.exec(args[0])?.[1];
        host = /\bhostname\s*:\s*([^,}]+)/.exec(args[0])?.[1];
      } else if (lang === "python" && (/(^|\.)(run|run_app)$|^(uvicorn\.run)$/.test(callee) || SERVER_CTOR.test(callee) || (n.chainHead && SERVER_CTOR.test(n.chainHead.callee))) && n.type !== "function_def") {
        // a keyword's name rides argKeys, aligned with args (`app.run(host=…)`)
        const kw = (k: string) => { const i = (n.argKeys ?? []).findIndex((ks) => ks?.length === 1 && ks[0] === k); return i >= 0 ? args[i] : undefined; };
        // 2026-11-03 (M-DECLARED.5): made and served in one chained expression,
        // `HTTPServer((h, p), H).serve_forever()`: its first call (parse_cst chainHead)
        const head = n.chainHead && SERVER_CTOR.test(n.chainHead.callee) ? n.chainHead : null;
        if (head || SERVER_CTOR.test(callee)) {
          const pair = /^\s*\(\s*([^,]+)\s*,\s*([^)]+)\)/.exec((head ? head.args : args)[0] ?? "");
          if (!pair) continue;
          fw = "http.server"; host = pair[1]; port = pair[2];
        } else {
          if (callee === "uvicorn.run") fw = "uvicorn";
          else if (/run_app$/.test(callee)) fw = "aiohttp";
          else if (!/^(flask|fastmcp)$/.test(framework)) continue; // some other `.run`
          if (fw === "fastmcp" && !/transport\s*=\s*["'](sse|streamable-http|http)["']/.test(args.join(" "))) continue; // stdio: nothing listens
          host = kw("host"); port = kw("port");
        }
        app = callee.includes(".") ? callee.slice(0, callee.lastIndexOf(".")) : null;
      } else continue;
      const h = valuesOf(host, nodes, opts.bindings, file, n);
      const def = host === undefined ? FRAMEWORK_HOST[fw] : undefined;
      if (def) h.values.push({ value: def.host, from: `${fw}'s default when no host is given (${def.source})` });
      // a guard that refuses any other host: only loopback binds, whatever is passed
      const refused = lang === "python" && host !== undefined ? refusalGuard(nodes, n, host) : null;
      if (refused !== null) h.values = [{ value: "127.0.0.1", from: `${file}:${refused} refuses any host but loopback before it listens` }];
      const p = valuesOf(port, nodes, opts.bindings, file, n);
      const appName = app?.split(".").pop() ?? null;
      const mounted = (x: Node) => { const c = x.funcName ?? x.callTarget ?? ""; return appName ? c === `${app}.use` || c.endsWith(`${appName}.use`) : /\.use$/.test(c); };
      const middleware = nodes.filter((x) => x.type === "call" && mounted(x)).map((x) => {
        const text = (x.args ?? []).join(", ");
        const guard = (x.args ?? []).some((a) => isGuard(a, extra));
        const cors = CORS_ANY.test(text) ? "any-origin" as const : /\bcors\s*\(/.test(text) ? "restricted" as const : undefined;
        return { text: text.slice(0, 100), line: x.line ?? null, guard, ...(cors ? { cors } : {}) };
      });
      const globalGuard = middleware.find((m) => m.guard && !/^\s*["'`]\//.test(m.text));
      const routes: Listener["routes"] = [];
      for (const x of nodes) {
        const c = x.funcName ?? x.callTarget ?? "";
        const path = lit(x.args?.[0] ?? "");
        if (lang === "jsts" && VERBS.test(c) && path?.startsWith("/") && (!appName || c.split(".").slice(-2, -1)[0] === appName)) {
          const inArgs = (x.args ?? []).slice(1).map((a) => isGuard(a, extra)).find(Boolean);
          // a guard called in the handler's own body: the nodes between this registration and its end
          const inBody = nodes.find((y) => y !== x && (y.line ?? 0) > (x.line ?? 0) && (y.line ?? 0) <= (x.endLine ?? x.line ?? 0) && isGuard(y.funcName ?? y.callTarget ?? "", extra));
          // 2026-10-29: or a gate by what it does, in the handler's own lines
          const gate = !inArgs && !inBody && opts.gates ? gateIn(nodes.filter((y) => y !== x && (y.line ?? 0) > (x.line ?? 0) && (y.line ?? 0) <= (x.endLine ?? x.line ?? 0)) as never, file, opts.gates) : null;
          const by = inArgs ?? (inBody ? (inBody.funcName ?? inBody.callTarget) : undefined) ?? (gate ? gateLabel(gate) : undefined) ?? (globalGuard && (globalGuard.line ?? 0) < (x.line ?? 0) ? globalGuard.text : undefined);
          routes.push({ method: lastOf(c).toUpperCase(), path, line: x.line ?? null, guarded: !!by, ...(by ? { by } : {}) });
        }
        if (lang === "python" && x.type === "function_def" && (x.decorators ?? []).some((d) => /\.(route|get|post|put|patch|delete)\s*\(/.test(d))) {
          const d = (x.decorators ?? []).find((y) => /\.(route|get|post|put|patch|delete)\s*\(/.test(y))!;
          const gate = opts.gates ? gateIn(nodes.filter((y) => y.id.startsWith(`${x.id}/`)) as never, file, opts.gates) : null;
          const by = (x.decorators ?? []).map((y) => isGuard(y.replace(/^@/, "").replace(/\(.*$/, ""), extra)).find(Boolean)
            ?? nodes.filter((y) => y.parentId === x.id).map((y) => isGuard(y.funcName ?? y.callTarget ?? "", extra)).find(Boolean)
            ?? (gate ? gateLabel(gate) : undefined);
          const method = /\.(get|post|put|patch|delete)\s*\(/.exec(d)?.[1] ?? /methods\s*=\s*\[\s*["'](\w+)["']/.exec(d)?.[1] ?? "GET";
          routes.push({ method: method.toUpperCase(), path: /\(\s*["']([^"']+)["']/.exec(d)?.[1] ?? "?", line: x.line ?? null, guarded: !!by, ...(by ? { by } : {}) });
        }
      }
      const guarded = !routes.length ? (globalGuard ? "all" : "no-routes") : routes.every((r) => r.guarded) ? "all" : routes.some((r) => r.guarded) ? "some" : "none";
      const corsAny = middleware.some((m) => m.cors === "any-origin") || nodes.some((x) => CORS_ANY.test(`${x.funcName ?? ""}(${(x.args ?? []).join(", ")})`) || (lang === "python" && CORS_ANY_PY.test(`${x.funcName ?? x.callTarget ?? ""}(${(x.args ?? []).join(", ")})`)));
      // the effects the threads through this file reach (on the IR node each step names)
      const reaches = new Set<string>();
      for (const t of env.threads ?? []) {
        if (!(t.filesReached ?? []).includes(file)) continue;
        for (const s of t.nodes ?? []) {
          if (!s.irNodeId) continue;
          for (const f of s.file ? [s.file] : t.filesReached ?? []) {
            const k = effectAt(f, s.irNodeId);
            if (k && PRIVILEGED.has(k)) { reaches.add(k); break; }
          }
        }
      }
      const proc = opts.identity?.(file, fw);
      out.push({
        file, line: n.line ?? null, nodeId: n.id, framework: fw, ...(proc ? { process: proc } : {}),
        host: { ...h, ...(def ? { frameworkDefault: def.host } : {}) }, port: p,
        exposure: exposureOf(h.values, h.names),
        middleware, routes, guarded,
        cors: corsAny ? "any-origin" : middleware.some((m) => m.cors === "restricted") ? "restricted" : "none",
        mcpTransport: nodes.some((x) => /^(StreamableHTTPServerTransport|SSEServerTransport)$/.test((x.funcName ?? x.callTarget ?? "").replace(/^new\s+/, ""))),
        reaches: [...reaches].sort(),
      });
    }
  }
  return out;
}
