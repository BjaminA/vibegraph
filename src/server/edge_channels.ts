// THE EDGE GRAMMAR (2026-12-08, PLAN-M-EXPLAIN E4; the owner's request on a
// FieldMap field proposal: "modular graphical arrow difference between nodes
// to signify encryption, checks, handshakes, api calls"). An edge was one kind
// of line with a text label; a reader could not see which hops are encrypted,
// which are checked, which are only planned. Each edge now carries four
// independent CHANNELS, each answering one question:
//
//   status       solid built (the code) · dashed planned (the plan) · dotted
//                observed in a run only
//   protection   single none · double TLS · double + lock mutual TLS · "?"
//   interaction  filled head call · open head one-way message · both heads
//                stream · diamond runs a command · dot = who opens it ·
//                clock = on a schedule
//   checks       badges: caller authenticated, credential verified, policy,
//                reply bound to a schema, input allowlisted, handshake
//
// Every value carries its KIND (DERIVED, STATED, PLANNED, OBSERVED) and its
// EVIDENCE. A mark with no evidence is not drawn; an unknown protection is
// "unknown" (drawn "?"), never a single line, because a single line would
// claim "no encryption". Read from the IR only: a call site's URL literal
// (or the module constant / local binding it names, one hop), its header
// keys, the model call it sends (model_calls.ts), the edge's kind and the
// tool's role. Nothing is guessed from a host name.

import type { ModelCall } from "./model_calls.ts";
import { enclosingFn } from "./model_calls.ts";
import type { EdgeChannels, Interaction } from "../shared/edge_grammar.ts";
export type { EdgeChannels } from "../shared/edge_grammar.ts";

type Node = Record<string, unknown> & { id: string; type?: string; line?: number };
export interface ChannelInputs {
  nodeAt: (file: string, nodeId: string) => Node | null;
  fileNodes: (file: string) => Node[] | null;
  /** the tool's stack role, for a `uses` edge */
  toolRole?: string | null;
  /** the schedule a call site's file runs on (or its box's), in words */
  scheduleOf?: (file: string) => string | null;
  /** the model calls of the project, for the schema check */
  modelCalls?: readonly ModelCall[];
}

/** Roles whose calls cross a network, where encryption is a question. */
const NETWORK_ROLES = new Set(["http-client", "model-api", "platform", "cloud", "db", "queue", "remote", "agent-protocol", "cache"]);
const SECURE = /^(https|wss|grpcs|rediss|amqps|mqtts|ftps)$/;
const PLAIN = /^(http|ws|grpc|redis|amqp|mqtt|ftp)$/;
const URL_RE = /^\s*[`"']?([a-z][a-z0-9+.-]*):\/\/([^/"'`\s:?#]*)/i;
const AUTH_KEY = /(^|\.)(authorization|x-api-key|api-key|apikey|x-auth-token|cookie|proxy-authorization)$/i;
const AUTH_TEXT = /\b(Authorization|X-Api-Key|Api-Key)\b/i;

/** A `with f(X) as y` item keeps no `args`: its first argument from the preview. */
const previewArg = (n: Node): string[] => {
  if (Array.isArray(n.args) || typeof n.preview !== "string") return [];
  const m = /^[\w.]+\(\s*("[^"]*"|'[^']*'|`[^`]*`|[A-Za-z_$][\w$.]*)/.exec(n.preview.trim());
  return m ? [m[1]] : [];
};
const strArgs = (n: Node): string[] => [
  ...(Array.isArray(n.args) ? (n.args as unknown[]).map(String) : previewArg(n)),
  ...(Array.isArray(n.kwargs) ? (n.kwargs as Array<{ value?: unknown }>).map((k) => String(k.value ?? "")) : []),
  ...(Array.isArray(n.literals) ? (n.literals as unknown[]).map(String) : []),
];
const keysOf = (n: Node): string[] => [
  ...(Array.isArray(n.argKeys) ? (n.argKeys as string[][]).flat() : []),
  ...(Array.isArray(n.kwargs) ? (n.kwargs as Array<{ name?: string }>).map((k) => String(k.name ?? "")) : []),
];

/** The same-function assignment that binds `name`, else the module one. */
function bindingOf(nodes: Node[], name: string, fn: string): Node | null {
  const at = (scope: (n: Node) => boolean) => nodes.find((n) => n.type === "assignment" && n.name === name && scope(n));
  return (fn !== "module" ? at((n) => enclosingFn(n.id) === fn) : undefined) ?? at((n) => !n.parentId) ?? null;
}

/** A call site and the one-hop bindings it reads (its receiver, its plain-name arguments). */
function expand(site: Node, nodes: Node[]): Node[] {
  const fn = enclosingFn(site.id);
  const out = [site];
  const callee = String(site.funcName ?? site.callTarget ?? "");
  const head = callee.includes(".") ? callee.split(".")[0] : null;
  const names = [...(head ? [head] : []), ...strArgs(site).map((a) => a.trim()).filter((a) => /^[A-Za-z_$][\w$]*$/.test(a))];
  for (const nm of names) {
    const b = bindingOf(nodes, nm, fn);
    if (b && !out.includes(b)) out.push(b);
  }
  return out;
}

/** The URL scheme a node's call names: a literal argument, or a constant it names (one hop). */
function schemeAt(n: Node, nodes: Node[]): { scheme: string; host: string } | null {
  for (const a of strArgs(n)) {
    const m = URL_RE.exec(a);
    if (m) return { scheme: m[1].toLowerCase(), host: m[2] };
    const nm = a.trim();
    if (/^[A-Z_][A-Z0-9_]*$|^[a-z_][\w]*_URL$/i.test(nm)) {
      const b = bindingOf(nodes, nm, enclosingFn(n.id));
      const p = typeof b?.preview === "string" ? b.preview : "";
      const mm = URL_RE.exec(p);
      if (mm) return { scheme: mm[1].toLowerCase(), host: mm[2] };
    }
  }
  return null;
}

const where = (file: string, n: Node) => `${file}:${n.line ?? 0}`;

/** The four channels of one edge, from its call sites. */
export function edgeChannels(
  e: { kind: string; protocol: string; from: string; to: string; evidence?: string; observedRuns?: number },
  sites: ReadonlyArray<{ file: string; nodeId: string }>,
  ctx: ChannelInputs,
): EdgeChannels {
  // status
  const status: EdgeChannels["status"] = e.evidence === "observed"
    ? { value: "observed", kind: "OBSERVED", evidence: "seen in a recorded run; no call site in the code says it" }
    : e.evidence === "declared" || e.evidence === "inferred"
      ? { value: "built", kind: "STATED", evidence: e.evidence === "declared" ? "the project's own declaration" : "a person-ratified claim" }
      : { value: "built", kind: "DERIVED", evidence: `the code: ${sites.length} call site${sites.length === 1 ? "" : "s"}` };

  // the call sites, each with the bindings it reads
  const read: Array<{ file: string; nodes: Node[]; all: Node[] }> = [];
  for (const s of sites) {
    const site = ctx.nodeAt(s.file, s.nodeId);
    const all = ctx.fileNodes(s.file) ?? [];
    if (site) read.push({ file: s.file, nodes: expand(site, all), all });
  }

  // interaction
  const proto = e.protocol.toLowerCase();
  const role = ctx.toolRole ?? null;
  let interaction: Interaction = "call";
  const tool = e.to.replace(/^tool:/, "");
  const an = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
  let why = e.kind === "uses" ? `${tool} is ${role && role !== "unknown" ? `${an(role)} tool` : "called"}: a call with a reply` : `${an(e.kind)} hop: a call with a reply`;
  const shellWord = e.kind === "uses" && (!role || role === "unknown") && read.length > 0 && read.every((r) => /\.(sh|bash)$/.test(r.file) || /\.github\/workflows\//.test(r.file));
  if (/postmessage/.test(proto)) { interaction = "message"; why = "postMessage: one-way messages between the two"; }
  else if (e.kind === "command" || role === "subprocess" || role === "shell" || shellWord) {
    interaction = "command";
    why = e.kind === "command" ? "a command hop: it runs the target" : shellWord ? `${tool} is a command word in a shell script: it runs a program` : `${tool} runs a command`;
  }
  else if (/queue|publish|emit/.test(proto) || role === "queue" || role === "log") { interaction = "message"; why = `${e.protocol}: a one-way message`; }
  else if (/websocket|\bws\b|stream|grpc|sse|tunnel/.test(proto)) { interaction = "stream"; why = `${e.protocol}: a stream both ways`; }
  const whens = [...new Set(sites.map((s) => ctx.scheduleOf?.(s.file) ?? null).filter((x): x is string => !!x))];
  const schedule = whens.length ? whens.join("; ") : null;

  // protection: only where a network is crossed
  let protection: EdgeChannels["protection"];
  const network = e.kind === "http" || e.kind === "tool" || (e.kind === "uses" && !!role && NETWORK_ROLES.has(role)) || /http|grpc|websocket|sql/.test(proto);
  if (network) {
    const seen: Array<{ p: "tls" | "none" | "mtls"; at: string; scheme: string; host: string }> = [];
    let unread = 0;
    for (const r of read) {
      const u = r.nodes.map((n) => schemeAt(n, r.all)).find((x) => x);
      if (!u) { unread++; continue; }
      const mtls = r.nodes.some((n) => keysOf(n).some((k) => /(^|\.)cert$/.test(k)));
      const p = SECURE.test(u.scheme) ? (mtls ? "mtls" : "tls") : PLAIN.test(u.scheme) ? "none" : null;
      if (!p) { unread++; continue; }
      seen.push({ p, at: where(r.file, r.nodes[0]), scheme: u.scheme, host: u.host });
    }
    const kinds = [...new Set(seen.map((s) => s.p))];
    const total = read.length || sites.length;
    const hosts = [...new Set(seen.map((s) => `${s.scheme}://${s.host}`))].slice(0, 3).join(", ");
    if (!seen.length) protection = { value: "unknown", kind: "DERIVED", evidence: `no URL is read at its ${total} call site${total === 1 ? "" : "s"}` };
    else if (kinds.length > 1) protection = { value: "mixed", kind: "DERIVED", evidence: seen.map((s) => `${s.scheme}://${s.host} (${s.at})`).join("; ") };
    // a protection is claimed for the edge only when every call site says it:
    // two https sites beside six that name no URL prove nothing about the six
    else if (unread) protection = { value: "unknown", kind: "DERIVED", evidence: `${seen.length} of ${total} call sites read ${kinds[0] === "none" ? "unencrypted" : "encrypted"} (${hosts}); ${unread} name no URL` };
    else {
      const s = seen[0];
      const loop = /^(127\.|localhost$|\[?::1\]?$)/.test(s.host);
      protection = {
        value: kinds[0], kind: "DERIVED",
        evidence: `${s.scheme}://${s.host} at ${s.at}${seen.length > 1 ? ` and ${seen.length - 1} more` : ""}${kinds[0] === "none" && loop ? "; loopback, this machine only" : ""}${kinds[0] === "mtls" ? "; a client certificate is passed" : ""}`,
      };
    }
  }

  // checks
  const checks: EdgeChannels["checks"] = [];
  const auth = read.flatMap((r) => r.nodes.filter((n) => keysOf(n).some((k) => AUTH_KEY.test(k)) || strArgs(n).some((a) => AUTH_TEXT.test(a) && /headers/i.test(a))).map((n) => where(r.file, n)));
  if (auth.length) checks.push({ value: "auth", kind: "DERIVED", evidence: `a credential is sent (an Authorization or key header) at ${auth[0]}${auth.length > 1 ? ` and ${auth.length - 1} more` : ""}` });
  const bound = (ctx.modelCalls ?? []).filter((mc) => (mc.binding === "json-schema" || mc.binding === "forced-tool")
    && read.some((r) => r.file === mc.file && mc.sentBy && r.nodes.some((n) => n.line === mc.sentBy!.line)));
  if (bound.length) {
    const mc = bound[0];
    const what = mc.name ? `\`${mc.name}\`` : mc.nameFrom ?? "a schema";
    const of = read.length > bound.length ? ` (${bound.length} of its ${read.length} call sites)` : "";
    checks.push({ value: "schema", kind: "DERIVED", evidence: `the reply is ${mc.binding === "json-schema" ? "bound to the JSON schema" : "forced through the tool"} ${what} at ${mc.file}:${mc.line}${bound.length > 1 ? ` and ${bound.length - 1} more` : ""}${of}` });
  }

  return {
    status,
    ...(protection ? { protection } : {}),
    interaction: { value: interaction, kind: "DERIVED", evidence: why, opener: e.from, ...(schedule ? { schedule } : {}) },
    checks,
  };
}
