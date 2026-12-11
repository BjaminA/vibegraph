// THE EDGE GRAMMAR (2026-12-08, PLAN-M-EXPLAIN E4; the owner's request on a
// field proposal: "modular graphical arrow difference between nodes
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

//
// 2026-12-09 (a field review of the edge grammar): loopback calls cross no
// network and leave the protection count; a check holds for the edge only at
// every call site, else it is PARTIAL and names the sites without it; a URL a
// project funnel takes as a parameter is read at each caller, one hop up
// (edge_url_read.ts); a credential in a shell `curl -H` / `--config` counts;
// an input checked by a project function with an early return on its error
// is "allowlisted"; and an edge may be read for one destination only
// (`dests`), where arch_model.ts splits a line by where it goes.
//
// 2026-12-11 (a second field review): a command that stays on this machine
// (`git status`, `tool --version`) leaves the count as loopback does, and a
// program with one transport (`gh`) proves its own (edge_commands.ts).

import type { ModelCall } from "./model_calls.ts";
import { enclosingFn } from "./model_calls.ts";
import type { CheckValue, EdgeChannels, Interaction } from "../shared/edge_grammar.ts";
import { bindingOf, destOf, isLoopback, keysOf, readItems, strArgs, type Item, type Node, type UrlInputs } from "./edge_url_read.ts";
import { readCommand, strayCommands } from "./edge_commands.ts";
export type { EdgeChannels } from "../shared/edge_grammar.ts";

export interface ChannelInputs extends UrlInputs {
  /** the files the edge's box reaches, and their lines: what else runs the same program (edge_commands.ts) */
  reached?: Iterable<string>;
  readLines?: (file: string) => string[] | null;
  /** the tool's stack role, for a `uses` edge */
  toolRole?: string | null;
  /** the schedule a call site's file runs on (or its box's), in words */
  scheduleOf?: (file: string) => string | null;
  /** the model calls of the project, for the schema check */
  modelCalls?: readonly ModelCall[];
  /** a call site whose URL names no host (same_origin.ts): it goes over whatever the page was loaded with */
  sameOrigin?: (file: string, nodeId: string) => boolean;
  /** read only the requests that go to these destinations (edge_url_read.ts destOf) */
  dests?: ReadonlySet<string>;
}

/** Roles whose calls cross a network, where encryption is a question. */
const NETWORK_ROLES = new Set(["http-client", "model-api", "platform", "cloud", "db", "queue", "remote", "agent-protocol", "cache"]);
const SECURE = /^(https|wss|grpcs|rediss|amqps|mqtts|ftps)$/;
const PLAIN = /^(http|ws|grpc|redis|amqp|mqtt|ftp)$/;
const AUTH_KEY = /(^|\.)(authorization|x-api-key|api-key|apikey|x-auth-token|cookie|proxy-authorization)$/i;
const AUTH_TEXT = /\b(Authorization|X-Api-Key|Api-Key)\b/i;

/** A credential sent by this node: a header key, a headers object, or a shell `curl` header. */
function sendsCredential(n: Node): boolean {
  if (keysOf(n).some((k) => AUTH_KEY.test(k))) return true;
  const args = strArgs(n);
  if (args.some((a) => AUTH_TEXT.test(a) && /headers/i.test(a))) return true;
  // curl: -H / --header "Authorization: …", a `header = "Authorization: …"` line
  // fed through --config / -K, --oauth2-bearer, -u / --user. Only for curl (and
  // wget's --header): `runuser -u`, `sudo -u` name a user, not a credential.
  const cmd = String(n.callTarget ?? n.funcName ?? n.name ?? "").split("/").pop() ?? "";
  if (cmd === "wget") return args.some((a, i) => (args[i - 1] === "--header" && AUTH_TEXT.test(a)) || /^--header=.*\b(Authorization|X-Api-Key|Api-Key)\b/i.test(a));
  if (cmd !== "curl") return false;
  return args.some((a, i) => {
    const prev = args[i - 1] ?? "";
    if ((prev === "-H" || prev === "--header") && AUTH_TEXT.test(a)) return true;
    if ((prev === "--config" || prev === "-K") && /\bheader\s*=\s*\\?["']?\s*(Authorization|X-Api-Key|Api-Key)\b/i.test(a)) return true;
    return prev === "--oauth2-bearer" || prev === "-u" || prev === "--user" || /^--(oauth2-bearer|user)=/.test(a);
  });
}

/** The input is a field of a value a project function returned, with an early return on that value's error first. */
function allowlistAt(it: Item, all: Node[]): string | null {
  const site = it.nodes[0];
  if (it.via || !site) return null;
  const arg = strArgs(site)[0]?.trim() ?? "";
  const m = /^([A-Za-z_$][\w$]*)\.[A-Za-z_$][\w$]*$/.exec(arg);
  if (!m) return null;
  const fn = enclosingFn(site.id);
  const b = bindingOf(all, m[1], fn);
  const callee = String(b?.callTarget ?? "");
  if (!b || !/^[A-Za-z_$][\w$]*$/.test(callee) || !all.some((n) => n.type === "function_def" && n.name === callee)) return null;
  const err = new RegExp(`(^|[^\\w$.])!?\\s*${m[1]}\\.(error|err|errors|invalid|ok|valid)\\b`);
  const g = all.find((n) => n.type === "if_stmt" && enclosingFn(n.id) === fn && (n.line ?? 0) > (b.line ?? 0) && (n.line ?? 0) <= (site.line ?? 0)
    && err.test(String(n.condition ?? "")) && (n.exits === "return" || n.exits === "raise" || n.exits === "throw" || all.some((x) => x.parentId === n.id && x.type === "return_stmt")));
  return g ? `the URL is \`${arg}\` from ${callee}() at ${it.file}:${b.line}, with an early return on \`${String(g.condition)}\` at ${it.file}:${g.line}` : null;
}

/** A check held at `hits` of `pool`: whole, or PARTIAL naming the sites without it. */
function checkOf(value: CheckValue["value"], hits: Item[], pool: Item[], say: string): CheckValue | null {
  if (!hits.length) return null;
  if (hits.length >= pool.length) return { value, kind: "DERIVED", evidence: say };
  const missing = pool.filter((p) => !hits.includes(p)).map((p) => p.at);
  return {
    value, kind: "DERIVED", of: { n: hits.length, m: pool.length, missing: missing.slice(0, 6) },
    evidence: `${say}; at ${hits.length} of ${pool.length} call sites, not at ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""}`,
  };
}
const more = (xs: string[]) => `${xs[0]}${xs.length > 1 ? ` and ${xs.length - 1} more` : ""}`;

/** The four channels of one edge, from its call sites. */
export function edgeChannels(
  e: { kind: string; protocol: string; from: string; to: string; evidence?: string; observedRuns?: number; fileOp?: string },
  sites: ReadonlyArray<{ file: string; nodeId: string }>,
  ctx: ChannelInputs,
): EdgeChannels {
  // the requests the call sites make, one per request
  const items = readItems(sites, ctx).filter((it) => !ctx.dests || ctx.dests.has(destOf(it.url)));
  const local = items.filter((it) => isLoopback(it.url));
  // a tool run as a command: what its words say (edge_commands.ts)
  const tool = e.to.replace(/^tool:/, "").split("@")[0];
  const cmds = new Map(e.kind === "uses" ? items.filter((it) => !it.url).map((it) => [it, readCommand(it, tool)] as const) : []);
  const stays = items.filter((it) => cmds.get(it)?.local);
  // "every call is local" is a claim about the box, so it is said only when no
  // file the box reaches runs this program another way
  const away = stays.length || [...cmds.values()].some((c) => c.asked) ? strayCommands(ctx.reached ?? [], ctx.reached && ctx.readLines, tool) : null;
  const here = [...stays, ...(away && !away.length ? items.filter((it) => cmds.get(it)?.asked) : [])];
  const net = items.filter((it) => !local.includes(it) && !here.includes(it));
  const allHere = here.length > 0 && !net.length && !!away && !away.length;
  const files = [...new Set(sites.map((s) => s.file))];
  const nSites = items.length || sites.length;

  // status
  const status: EdgeChannels["status"] = e.evidence === "observed"
    ? { value: "observed", kind: "OBSERVED", evidence: "seen in a recorded run; no call site in the code says it" }
    : e.evidence === "declared" || e.evidence === "inferred"
      ? { value: "built", kind: "STATED", evidence: e.evidence === "declared" ? "the project's own declaration" : "a person-ratified claim" }
      : { value: "built", kind: "DERIVED", evidence: `the code: ${nSites} call site${nSites === 1 ? "" : "s"}` };

  // interaction
  const proto = e.protocol.toLowerCase();
  const role = ctx.toolRole ?? null;
  let interaction: Interaction = "call";
  const an = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
  let why = e.kind === "uses" ? `${tool} is ${role && role !== "unknown" ? `${an(role)} tool` : "called"}: a call with a reply` : `${an(e.kind)} hop: a call with a reply`;
  const shellWord = e.kind === "uses" && (!role || role === "unknown") && files.length > 0 && files.every((f) => /\.(sh|bash)$/.test(f) || /\.github\/workflows\//.test(f));
  if (/postmessage/.test(proto)) { interaction = "message"; why = "postMessage: one-way messages between the two"; }
  else if (e.fileOp) why = `${e.protocol}: the target is handled as a file, it is not run`;
  else if (e.kind === "command" || role === "subprocess" || role === "shell" || shellWord) {
    interaction = "command";
    why = e.kind === "command" ? "a command hop: it runs the target" : shellWord ? `${tool} is a command word in a shell script: it runs a program` : `${tool} runs a command`;
  }
  else if (/queue|publish|emit/.test(proto) || role === "queue" || role === "log") { interaction = "message"; why = `${e.protocol}: a one-way message`; }
  else if (/websocket|\bws\b|stream|grpc|sse|tunnel/.test(proto)) { interaction = "stream"; why = `${e.protocol}: a stream both ways`; }
  const whens = [...new Set(sites.map((s) => ctx.scheduleOf?.(s.file) ?? null).filter((x): x is string => !!x))];
  const schedule = whens.length ? whens.join("; ") : null;

  // protection: only where a network is crossed. A call to loopback (127.*,
  // localhost, ::1) stays on this machine: it is said, and not counted.
  let protection: EdgeChannels["protection"];
  const network = e.kind === "http" || e.kind === "tool" || (e.kind === "uses" && !!role && NETWORK_ROLES.has(role)) || /http|grpc|websocket|sql/.test(proto);
  const loopSaid = local.length ? `${local.length === items.length ? "every call goes" : `${local.length} more call${local.length === 1 ? " goes" : "s go"}`} to loopback (${local[0].url!.scheme}://${local[0].url!.host} at ${local[0].at}): this machine only, not counted` : "";
  const hereSaid = here.length ? `${here.length === items.length ? "every call is" : `${here.length} more call${here.length === 1 ? " is" : "s are"}`} a local command (${cmds.get(here[0])!.local ?? `what ${tool} is asked by its callers`} at ${here[0].at}): no network, not counted` : "";
  const aside = [loopSaid, hereSaid].filter(Boolean).join("; ");
  if (network && !net.length && here.length && !allHere) {
    const also = away?.length ? `the files this box reaches also run ${away.slice(0, 2).map((x) => `${x.says} at ${x.at}`).join(", ")}${away.length > 2 ? ` and ${away.length - 2} more` : ""}` : `the files this box reaches were not read for other ${tool} commands`;
    protection = { value: "unknown", kind: "DERIVED", evidence: `${also}; ${aside}` };
  } else if (network && !(!net.length && (local.length || here.length))) {
    const seen: Array<{ p: "tls" | "none" | "mtls"; at: string; scheme: string; host: string }> = [];
    let unread = 0;
    const oneWay: string[] = [];
    for (const it of net) {
      const u = it.url;
      const fixed = cmds.get(it)?.transport;
      if (!u && fixed) { oneWay.push(`${fixed.say} (${it.at})`); seen.push({ p: fixed.p, at: it.at, scheme: "https", host: "its host" }); continue; }
      if (!u) { unread++; continue; }
      const mtls = it.nodes.some((n) => keysOf(n).some((k) => /(^|\.)cert$/.test(k)));
      const p = SECURE.test(u.scheme) ? (mtls ? "mtls" : "tls") : PLAIN.test(u.scheme) ? "none" : null;
      if (!p) { unread++; continue; }
      seen.push({ p, at: it.at, scheme: u.scheme, host: u.host });
    }
    const kinds = [...new Set(seen.map((s) => s.p))];
    const total = net.length || (local.length || here.length ? 0 : sites.length);
    const hosts = [...new Set(seen.map((s) => `${s.scheme}://${s.host}`))].slice(0, 3).join(", ");
    const also = away?.length ? `; among the commands that may leave: ${away.slice(0, 2).map((x) => `${x.says} at ${x.at}`).join(", ")}${away.length > 2 ? ` and ${away.length - 2} more` : ""}` : "";
    const tail = `${also}${aside ? `; ${aside}` : ""}`;
    const dflt = [...new Set(net.map((it) => it.url?.defaultOf).filter(Boolean))].map((v) => `$${v}`);
    const dfltSaid = dflt.length ? `; the default, which ${dflt.join(", ")} can replace` : "";
    const same = sites.length > 0 && !!ctx.sameOrigin && sites.every((s) => ctx.sameOrigin!(s.file, s.nodeId));
    if (!seen.length && same) protection = { value: "unknown", kind: "DERIVED", evidence: "same origin: the request goes over whatever the page was loaded with, and the code does not say which (a stated connection fact can: `connection add`)" };
    else if (!seen.length) protection = { value: "unknown", kind: "DERIVED", evidence: `no URL is read at its ${total} call site${total === 1 ? "" : "s"}${tail}` };
    else if (kinds.length > 1) protection = { value: "mixed", kind: "DERIVED", evidence: seen.map((s) => `${s.scheme}://${s.host} (${s.at})`).join("; ") + tail };
    // a protection is claimed for the edge only when every call site says it:
    // two https sites beside six that name no URL prove nothing about the six
    else if (unread) protection = { value: "unknown", kind: "DERIVED", evidence: `${seen.length} of ${total} call sites read ${kinds[0] === "none" ? "unencrypted" : "encrypted"} (${hosts}); ${unread} name no URL${tail}` };
    else {
      const s = seen[0];
      protection = {
        value: kinds[0], kind: "DERIVED",
        evidence: oneWay.length === seen.length ? `${oneWay[0].replace(/\)$/, "")}${oneWay.length > 1 ? ` and ${oneWay.length - 1} more` : ""})${tail}` : `${s.scheme}://${s.host} at ${s.at}${seen.length > 1 ? ` and ${seen.length - 1} more` : ""}${kinds[0] === "mtls" ? "; a client certificate is passed" : ""}${dfltSaid}${tail}`,
      };
    }
  }
  if (network && aside && !net.length && !protection) why = `${why}; ${aside.replace(/this machine only, not counted/, "this machine only, no network crossed").replace(/no network, not counted/, "no network crossed")}`;

  // checks: held for the edge only at every call site (loopback calls aside)
  const pool = net.length ? net : items;
  const checks: EdgeChannels["checks"] = [];
  const authed = pool.filter((it) => it.nodes.some(sendsCredential));
  const authAt = authed.map((it) => it.nodes.find(sendsCredential)!).map((n, i) => `${authed[i].file}:${n.line ?? 0}`);
  const auth = authed.length ? checkOf("auth", authed, pool, `a credential is sent (an Authorization or key header) at ${more(authAt)}`) : null;
  if (auth) checks.push(auth);
  const boundBy = (it: Item) => (ctx.modelCalls ?? []).find((mc) => (mc.binding === "json-schema" || mc.binding === "forced-tool")
    && it.file === mc.file && mc.sentBy && it.nodes.some((n) => n.line === mc.sentBy!.line));
  const bound = pool.filter((it) => boundBy(it));
  if (bound.length) {
    const mc = boundBy(bound[0])!;
    const what = mc.name ? `\`${mc.name}\`` : mc.nameFrom ?? "a schema";
    const c = checkOf("schema", bound, pool, `the reply is ${mc.binding === "json-schema" ? "bound to the JSON schema" : "forced through the tool"} ${what} at ${mc.file}:${mc.line}${bound.length > 1 ? ` and ${bound.length - 1} more` : ""}`);
    if (c) checks.push(c);
  }
  const listed = pool.map((it) => ({ it, say: allowlistAt(it, ctx.fileNodes(it.file) ?? []) })).filter((x): x is { it: Item; say: string } => !!x.say);
  if (listed.length) {
    const c = checkOf("allowlist", listed.map((x) => x.it), pool, listed[0].say + (listed.length > 1 ? ` (and ${listed.length - 1} more)` : ""));
    if (c) checks.push(c);
  }

  return {
    status,
    ...(protection ? { protection } : {}),
    interaction: { value: interaction, kind: "DERIVED", evidence: why, opener: e.from, ...(schedule ? { schedule } : {}) },
    checks,
  };
}
