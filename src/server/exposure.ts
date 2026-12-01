// ONE CHECK FOR A WHOLE CLASS (2026-10-23, from a field review): a listener
// exposed beyond loopback, whose handlers reach a privileged capability (a
// database, a subprocess, the filesystem, the network, or an MCP transport's
// tools), with no authentication guard before them. Every Express, Fastify,
// Flask or FastMCP server in any project gets it; the MCP spec's "gate every
// HTTP method with bearer auth" is one instance. The facts are
// src/server/listeners.ts; where the project names its own gate (a stated
// calls-through rule's guard, a ratified spec's `guards: ["auth"]`), that
// counts as a guard.
//
// Said, not decided: a guard is recognised by name and position, not proved
// to reject; an exposure of "depends" means the code's default and a deploy's
// value disagree, so which applies is the deploy's to say.

import { findListeners, type Listener, type ListenerEnv } from "./listeners.ts";
import { namedGuard, nextCensus, nextServers } from "./next_server.ts";
import { edgeServers } from "./edge_servers.ts";
import { gateContext } from "./gate_behaviour.ts";
import { processIdentities } from "./process_identity.ts";
import { manifestDirsFor } from "./manifest_dirs.ts";
import type { EntryPoint } from "../shared/protocol.ts";
import { cannotStartNote, missingByFile, missingImports } from "./missing_imports.ts";
import { importGraph, workspacePackages } from "./import_graph.ts";
import type { Binding } from "../shared/bindings.ts";
import { commandServers } from "./command_servers.ts";
import { readInfraManifests } from "./infra_manifests.ts";
import { savedHostObservation } from "./host_saved.ts";
import { agreedEntries } from "./stated_registry.ts";
import type { ScheduleWhat } from "./schedules.ts";

export interface ExposureFinding {
  severity: "high" | "review";
  file: string; line: number | null;
  /** one line each: where it binds, what guards it, what it reaches */
  why: string[];
  listener: Listener;
  /** the rule a person could state to keep it */
  suggestedRule: string;
}

const EXPOSE: Record<Listener["exposure"], string> = {
  "all-interfaces": "binds every interface",
  depends: "binds every interface or only loopback, depending on which value applies",
  specific: "binds a specific address (reachable from that network)",
  loopback: "binds loopback only",
  unknown: "binds an address the code and the committed configuration do not say",
  public: "is served on the public internet by its platform",
  triggered: "is served by whatever triggers it (an API gateway, a function URL, a queue), which the code does not say",
};

export function exposureFindings(listeners: readonly Listener[]): ExposureFinding[] {
  const out: ExposureFinding[] = [];
  for (const l of listeners) {
    if (l.exposure === "loopback") continue;
    const privileged = l.reaches.length > 0 || l.mcpTransport;
    const unguarded = l.guarded === "none" || l.guarded === "no-routes" || l.guarded === "some";
    if (!privileged || !unguarded) continue;
    const hosts = l.host.values.map((v) => `\`${v.value}\` (${v.from})`).join("; ") || (l.host.names.length ? `from ${l.host.names.map((n) => `\`${n}\``).join(", ")}, which nothing committed sets` : "not given");
    const open = l.routes.filter((r) => !r.guarded).map((r) => `${r.method} ${r.path}`);
    const census = l.framework === "next" ? nextCensus(l) : null;
    const why = [
      ...(l.cannotStart ? [`${l.cannotStart}: nothing listens until that is fixed`] : []),
      `${EXPOSE[l.exposure]}: host ${hosts}${l.port.values.length ? `, port ${[...new Set(l.port.values.map((v) => v.value))].join(" or ")}` : ""}`,
      ...(census ? [`of its ${l.routes.length} routes, ${census.identity} check who is calling, ${census.rateLimitOnly} only rate-limit, ${census.neither} have neither (some are public on purpose: say which with a rule)`] : []),
      l.guarded === "some" ? `some routes have no authentication guard before them: ${open.slice(0, 6).join(", ")}` : `no authentication guard before its handlers${open.length ? ` (${open.slice(0, 6).join(", ")}${open.length > 6 ? ", …" : ""})` : ""}`,
      `its handlers reach: ${[...l.reaches, ...(l.mcpTransport ? ["an MCP transport's tools"] : [])].join(", ")}`,
      ...(l.cors === "any-origin" ? ["CORS is open to any origin: any web page a person visits can call it from their browser"] : []),
    ];
    out.push({
      severity: l.exposure === "unknown" || l.exposure === "triggered" || l.guarded === "some" || l.cannotStart ? "review" : "high",
      file: l.file, line: l.line, why, listener: l,
      suggestedRule: `every route of ${l.process ? `${l.process.label} (the ${l.framework} server)` : `the ${l.framework} server at ${l.file}`} passes an authentication guard before its handler (or it binds 127.0.0.1)`,
    });
  }
  return out.sort((a, b) => (a.severity === b.severity ? a.file.localeCompare(b.file) : a.severity === "high" ? -1 : 1));
}

/** The guards a project names itself: stated calls-through rules' guards, and
 *  the operations ratified specs say `guards: ["auth"]`. */
export function statedGuards(constraints: ReadonlyArray<{ check?: unknown; checks?: unknown[] }>, specs: ReadonlyArray<{ status?: string; operations?: Array<{ name: string; guards?: string[] }> }>): string[] {
  const out = new Set<string>();
  for (const c of constraints) {
    for (const k of [c.check, ...(c.checks ?? [])] as Array<{ rule?: string; through?: unknown } | undefined>) {
      if (k?.rule === "calls-through" && typeof k.through === "string") out.add(k.through.split(".").pop()!);
    }
  }
  for (const s of specs) if (s.status === "ratified") for (const o of s.operations ?? []) if (o.guards?.includes("auth")) out.add(o.name.split("(")[0].split(/[.\s#:]+/).filter(Boolean).pop()!);
  return [...out];
}

/** `root` lets a Next app's package.json say where `next start` binds (next_server.ts).
 *  `names` (2026-10-29): the box names a person stated, so a server is named as the map names it. */
export function exposureReport(env: ListenerEnv & { entryPoints?: EntryPoint[] }, opts: { bindings?: ReadonlyMap<string, Binding>; guards?: Iterable<string>; root?: string; names?: Readonly<Record<string, string>> } = {}): { listeners: Listener[]; findings: ExposureFinding[] } {
  const edges = importGraph(env.files as never, opts.root ? workspacePackages(opts.root) : []);
  // 2026-10-29: a gate recognised by what it does, and the process each server is
  const extra = new Set(opts.guards ?? []);
  const gates = gateContext(env.files as never, edges, (c) => namedGuard(c, extra));
  const identity = processIdentities({ entryPoints: env.entryPoints ?? [], manifestDirs: manifestDirsFor(opts.root ?? null, Object.keys(env.files)), languageOf: (f) => env.files[f]?.language ?? null, ...(opts.names ? { names: opts.names } : {}) });
  const listeners = [...findListeners(env, { ...opts, gates, identity }), ...nextServers(env, { ...opts, gates, identity }), ...edgeServers(env, { ...opts, gates, identity }),
    // 2026-11-03 (M-DECLARED.5): servers a command line starts (command_servers.ts)
    ...commandServers(launchCommands(env, opts.root ?? null))];
  // 2026-10-28: a server whose own file imports what is not in the tree cannot start
  const missing = missingByFile(missingImports(edges, opts.root ?? null));
  for (const l of listeners) { const m = missing.get(l.file); if (m) l.cannotStart = cannotStartNote(m); }
  return { listeners, findings: [...exposureFindings(listeners), ...hostOnlyFindings(opts.root ?? null, listeners)] };
}

/** Every command line the project launches: a shell call, a Procfile line, an agreed schedule. */
function launchCommands(env: ListenerEnv, root: string | null): Array<{ text: string; file: string; line: number | null }> {
  const out: Array<{ text: string; file: string; line: number | null }> = [];
  for (const [file, ir] of Object.entries(env.files)) {
    if (ir.language !== "bash") continue;
    for (const n of ir.nodes ?? []) if (n.type === "call" && n.funcName) out.push({ text: [n.funcName, ...(n.args ?? [])].join(" "), file, line: n.line ?? null });
  }
  if (root) {
    for (const f of readInfraManifests(root).facts) if ((f.kind === "process" || f.kind === "exec") && f.detail) out.push({ text: f.detail, file: f.file, line: f.line });
    for (const e of agreedEntries<ScheduleWhat>(root, "schedule")) if (e.what.command) out.push({ text: e.what.command, file: ".vibegraph/schedule.json", line: null });
  }
  return out;
}

/** 2026-11-03 (M-DECLARED.5, a field review: the one port bound to every
 *  interface on its host belonged to a daemon outside the repository, and
 *  exposure could not see it): a listener the saved host observation
 *  (`vibegraph host`) shows on every interface, at a port nothing in the
 *  project listens on. Review, never high: who it lets in is its own
 *  configuration's, which the repository does not hold. */
function hostOnlyFindings(root: string | null, listeners: readonly Listener[]): ExposureFinding[] {
  const obs = root ? savedHostObservation(root) : null;
  if (!obs) return [];
  const ports = new Set(listeners.flatMap((l) => l.port.values.map((v) => String(v.value))));
  const wide = obs.listeners.filter((o) => /^(0\.0\.0\.0|::|\[::\]|\*)$/.test(o.host) && !ports.has(String(o.port)));
  const byPort = new Map<number, (typeof wide)[number]>();
  for (const o of wide) if (!byPort.has(o.port)) byPort.set(o.port, o);
  const found = [...byPort.values()].sort((a, b) => a.port - b.port);
  if (!found.length) return [];
  // one finding for the host: on a machine several projects share, each
  // listener stated apart buried the project's own servers
  const said = (o: (typeof found)[number]) => `${o.host}:${o.port}${o.process ? ` (${o.process})` : ""}`;
  const listener: Listener = {
    file: "(this host)", line: null, nodeId: "host:wide", framework: found.length === 1 ? found[0].process ?? "a process" : `${found.length} processes`,
    host: { values: found.map((o) => ({ value: o.host, from: `observed by vibegraph host at ${obs.at}` })), names: [] },
    port: { values: found.map((o) => ({ value: String(o.port), from: `observed by vibegraph host at ${obs.at}` })), names: [] },
    exposure: "all-interfaces", middleware: [], routes: [], guarded: "no-routes", cors: "none", mcpTransport: false, reaches: [],
  };
  return [{
    severity: "review" as const, file: "(this host)", line: null, listener,
    why: [
      `${found.length} listener(s) on every interface that no file in the project starts, observed ${obs.at}: ${found.slice(0, 12).map(said).join(", ")}${found.length > 12 ? `, and ${found.length - 12} more` : ""}`,
      "each is a daemon or another project configured outside this repository; who it lets in is its own configuration's",
    ],
    suggestedRule: "each binds 127.0.0.1, or a firewall keeps its port closed (the daemon's own configuration, outside the repository)",
  }];
}

/** A server as the map names it, with where it was read: a Next app's file is its first route */
export function serverName(l: Listener): string {
  const at = `\`${l.file}${l.line ? `:${l.line}` : ""}\``;
  if (!l.process) return at;
  return `${l.process.label}${l.process.source === "stated" ? " (stated name)" : ""}, ${l.framework === "next" ? `first route read at ${at}` : at}`;
}

export function formatExposureMd(r: { listeners: Listener[]; findings: ExposureFinding[] }): string {
  const lines = [
    "# Who can reach each server (derived; a place to look, not a verdict)",
    "",
    `${r.listeners.length} server(s) found. For each: where it binds (the host at its listen call, its configuration's values, or the framework's default when none is given), what it mounts before its handlers, which routes pass an authentication guard, and what its handlers reach. A guard is recognised by name, by a ratified spec, or by a stated rule naming the project's gate; it is not proved to reject.`,
    "",
    `## Exposed, privileged and not guarded (${r.findings.length})`,
    "",
    ...(r.findings.length ? r.findings.flatMap((f) => [`### ${serverName(f.listener)} (${f.listener.framework}, ${f.severity === "high" ? "HIGH" : "review"})`, "", ...f.why.map((w) => `- ${w}`), `- a rule that would keep it: ${f.suggestedRule}`, ""]) : ["None matched.", ""]),
    "## Every server",
    "",
    "| server | binds | guarded | CORS | reaches |",
    "|---|---|---|---|---|",
    ...r.listeners.map((l) => `| ${serverName(l)} (${l.framework}) | ${l.exposure} | ${l.guarded} | ${l.cors} | ${l.reaches.join(", ") || "nothing privileged"}${l.mcpTransport ? ", MCP tools" : ""} |`),
    "",
  ];
  return lines.join("\n");
}
