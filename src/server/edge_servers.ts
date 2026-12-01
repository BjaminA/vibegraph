// EDGE AND SERVERLESS HANDLERS ARE SERVERS (2026-10-30, a field review: a
// Worker's fetch handler was discovered as an entry point and never listed as
// exposed, because exposure read only `.listen()`-style servers; Lambda
// handlers, `Deno.serve` and Vercel / Netlify functions were not recognised).
// Each becomes one Listener (listeners.ts' shape, so exposure.ts reads it):
//
//   worker   a Workers module's `fetch` (the route entry discovery seeds):
//            served by the platform on the public internet
//   deno     `Deno.serve(handler)` / `Deno.serve({ port, hostname }, handler)`:
//            0.0.0.0:8000 unless given (docs.deno.com/api/deno/~/Deno.serve)
//   vercel   a default-exported handler under `api/` beside a vercel.json,
//            or any `api/` default export when the project names vercel
//   netlify  `netlify/functions/*`: an exported `handler` or default export
//   lambda   an exported `handler` / `lambda_handler(event, context)`: its
//            exposure DEPENDS on what fronts it (an API Gateway, a function
//            URL), which the code does not say
//
// A route's guard is read as everywhere else: a name that checks who calls,
// or a gate recognised by what it does (gate_behaviour.ts), in the handler.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { gateLabel, type Listener, type ListenerEnv } from "./listeners.ts";
import { gateIn, type GateContext } from "./gate_behaviour.ts";
import { namedGuard } from "./next_server.ts";

interface Node { id: string; type: string; name?: string; line?: number; parentId?: string | null; isExported?: boolean; isDefaultExport?: boolean; funcName?: string; callTarget?: string; args?: string[]; params?: string[] }
interface EntryLike { id: string; file?: string; irNodeId?: string; framework?: string | null; metadata?: Record<string, unknown> }
type Kind = "worker" | "deno" | "vercel" | "netlify" | "lambda";
const PRIVILEGED = new Set(["db", "subprocess", "fs", "http"]);

const PUBLIC: Record<Exclude<Kind, "deno" | "lambda">, string> = {
  worker: "the Workers platform serves it on its routes and custom domains (developers.cloudflare.com/workers/configuration/routing/)",
  vercel: "Vercel serves each api/ function on the deployment's public URL (vercel.com/docs/functions)",
  netlify: "Netlify serves each function at /.netlify/functions/<name> (docs.netlify.com/functions/overview/)",
};

export function edgeServers(env: ListenerEnv & { entryPoints?: ReadonlyArray<EntryLike> }, opts: { guards?: Iterable<string>; root?: string; gates?: GateContext; identity?: (file: string, framework: string) => Listener["process"] } = {}): Listener[] {
  const extra = new Set(opts.guards ?? []);
  const handlers: Array<{ kind: Kind; file: string; fn: Node; host?: string; port?: string; from?: string }> = [];
  const vercel = !!opts.root && existsSync(join(opts.root, "vercel.json"));
  for (const [file, ir] of Object.entries(env.files)) {
    const nodes = (ir.nodes ?? []) as Node[];
    const top = nodes.filter((n) => n.type === "function_def" && !n.parentId);
    for (const n of nodes) {
      const callee = n.funcName ?? n.callTarget ?? "";
      if (ir.language === "jsts" && callee === "Deno.serve" && !n.parentId) {
        const obj = /^\s*\{/.test(n.args?.[0] ?? "") ? n.args![0] : "";
        handlers.push({ kind: "deno", file, fn: n, port: /\bport\s*:\s*([^,}]+)/.exec(obj)?.[1]?.trim(), host: /\bhostname\s*:\s*([^,}]+)/.exec(obj)?.[1]?.trim(), from: `${file}: Deno.serve(…)` });
      }
    }
    if (ir.language === "jsts" && /(^|\/)netlify\/functions\//.test(file)) {
      for (const fn of top.filter((f) => f.isDefaultExport || (f.isExported && f.name === "handler"))) handlers.push({ kind: "netlify", file, fn });
    } else if (ir.language === "jsts" && /(^|\/)api\//.test(file) && vercel) {
      for (const fn of top.filter((f) => f.isDefaultExport)) handlers.push({ kind: "vercel", file, fn });
    }
    const lambda = top.find((f) => (f.name === "handler" || f.name === "lambda_handler")
      && (ir.language === "python" || f.isExported) && /^(event|_?event)\b/.test(String(f.params?.[0] ?? "")));
    if (lambda && !handlers.some((h) => h.file === file)) handlers.push({ kind: "lambda", file, fn: lambda });
  }
  for (const e of env.entryPoints ?? []) {
    if (e.framework !== "worker" || e.metadata?.handler !== "fetch" || !e.file) continue;
    const fn = ((env.files[e.file]?.nodes ?? []) as Node[]).find((n) => n.id === e.irNodeId);
    if (fn) handlers.push({ kind: "worker", file: e.file, fn });
  }
  // what a handler reaches: the effects in its own body and in the bodies of
  // the functions its file's threads walk (a `return fetch(…)` is in a body,
  // not a thread terminal; a Lambda has no thread at all)
  const effectsIn = (file: string, fnId: string, into: Set<string>) => {
    for (const n of (env.files[file]?.nodes ?? []) as Array<Node & { effectKind?: string }>) {
      if (n.effectKind && PRIVILEGED.has(n.effectKind) && n.id.startsWith(`${fnId}/`)) into.add(n.effectKind);
    }
  };
  const reachesFrom = (file: string, fnId: string) => {
    const out = new Set<string>();
    effectsIn(file, fnId, out);
    for (const t of env.threads ?? []) {
      if (!(t.filesReached ?? []).includes(file)) continue;
      for (const st of t.nodes ?? []) if ((st.kind === "seed" || st.kind === "step") && st.file && st.irNodeId) effectsIn(st.file, st.irNodeId, out);
    }
    return [...out].sort();
  };
  return handlers.map((h) => {
    const body = ((env.files[h.file]?.nodes ?? []) as Node[]).filter((n) => n.id.startsWith(`${h.fn.id}/`));
    const named = body.find((n) => { const c = (n.funcName ?? n.callTarget ?? "").replace(/^await\s+/, ""); return c && namedGuard(c, extra); });
    const gate = !named && opts.gates ? gateIn(body as never, h.file, opts.gates) : null;
    const by = named ? (named.funcName ?? named.callTarget) : gate ? gateLabel(gate) : undefined;
    const guarded = !!named || !!gate;
    const deno = h.kind === "deno";
    const lambda = h.kind === "lambda";
    const host = deno
      ? (h.host ? { values: [{ value: h.host, from: h.from! }], names: [] } : { values: [{ value: "0.0.0.0", from: "Deno.serve's default (docs.deno.com/api/deno/~/Deno.serve)" }], names: [], frameworkDefault: "0.0.0.0" })
      : { values: [], names: [], ...(lambda ? {} : { frameworkDefault: PUBLIC[h.kind as keyof typeof PUBLIC] }) };
    const port = deno ? { values: [{ value: h.port ?? "8000", from: h.port ? h.from! : "Deno.serve's default" }], names: [] } : { values: [], names: [] };
    const exposure: Listener["exposure"] = lambda ? "triggered" : !deno ? "public"
      : h.host && /^(127\.|localhost|::1)/.test(h.host.replace(/^["']/, "")) ? "loopback" : "all-interfaces";
    const proc = opts.identity?.(h.file, h.kind);
    return {
      file: h.file, line: h.fn.line ?? null, nodeId: h.fn.id, framework: h.kind, host, port, exposure, ...(proc ? { process: proc } : {}),
      middleware: [], routes: [{ method: "ANY", path: lambda ? "(the event its trigger sends)" : "*", line: h.fn.line ?? null, guarded, ...(by ? { by } : {}) }],
      guarded: guarded ? "all" : "none", cors: "none", mcpTransport: false, reaches: reachesFrom(h.file, h.fn.id),
    };
  });
}
