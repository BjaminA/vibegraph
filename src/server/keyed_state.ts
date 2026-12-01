// STATE KEYED BY THE WRONG THING (2026-10-23, from a field review: every
// signed-in user of a chat shared ONE server-side conversation. The handler
// verified who was calling, one call before it looked the conversation up in
// a module-level Map, keyed by a `sessionId` the client sent, which defaulted
// to "default").
//
// Taint tracks values that must not be trusted; IDENTITY is the opposite, a
// value that must be used. The check: shared state (a module-level Map, Set,
// cache or plain object, which outlives a request) is read or written in a
// function where a VERIFIED identity is in scope (the result of an
// authentication call), and the key is a constant or comes from the request
// instead of from that identity. A cross-tenant leak candidate, said as one:
// name-based, and a key built from the identity a few hops away reads as not.

import { GUARD_NAME } from "./listeners.ts";
import { callsInText } from "./dataflow_text.ts";

interface Node { id: string; type: string; parentId?: string | null; line?: number; name?: string; funcName?: string; callTarget?: string; args?: string[]; preview?: string; value?: string }
interface Files { [file: string]: { language?: string; nodes?: Node[] } }

export interface KeyedStateFinding {
  file: string; line: number | null; fn: string;
  /** the shared container and the key expression */
  state: string; key: string;
  keyKind: "constant" | "request" | "other";
  /** the identity in scope, and where it was verified */
  identity: { name: string; line: number | null; via: string };
}

/** A call that hands back who is calling: a session read, a token check, a project's gate. */
const IDENTITY_CALL = /^(get_?(server_?)?session|auth|current_?user|get_?(current_?)?user|verify\w*|require_?(user|session|auth)\w*|authenticate\w*|gate\w*|check_?auth\w*|who_?am_?i)$/i;
const SHARED_INIT = /^(new\s+)?(Map|Set|WeakMap|LRUCache|LRU|NodeCache|TTLCache|defaultdict|OrderedDict|dict)\b|^\{\s*\}$|^\[\s*\]$|^dict\(\)$/;
const REQUEST = /\b(req|request|body|params|query|args|input|payload|event|msg|message|searchParams|formData)\b/;
const ACCESS = /^([A-Za-z_$][\w$]*)\.(get|set|has|delete|getOrInsert)$/;

const lastOf = (s: string) => s.replace(/^await\s+/, "").split(/[.(]/).filter(Boolean).pop() ?? s;

export function keyedStateFindings(files: Files, opts: { guards?: Iterable<string> } = {}): KeyedStateFinding[] {
  const extra = new Set(opts.guards ?? []);
  const out: KeyedStateFinding[] = [];
  for (const [file, ir] of Object.entries(files)) {
    const nodes = ir.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    // module-level containers: they outlive a request
    const shared = new Set(nodes.filter((n) => n.type === "assignment" && !n.parentId && n.name && /^[A-Za-z_$][\w$]*$/.test(n.name)
      && SHARED_INIT.test(String(n.callTarget ? `${n.callTarget}(` : n.preview ?? "").replace(/^new\s+/, "new "))).map((n) => n.name!));
    if (!shared.size) continue;
    const fnOf = (n: Node): Node | null => { let p = n.parentId ? byId.get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined; return p ?? null; };
    // the identity each function verifies
    const identities = new Map<string, { name: string; line: number | null; via: string }>();
    for (const n of nodes) {
      if (n.type !== "assignment" || !n.name || !n.callTarget) continue;
      const callee = lastOf(n.callTarget);
      if (!IDENTITY_CALL.test(callee) && !GUARD_NAME.test(callee) && !extra.has(callee)) continue;
      const fn = fnOf(n);
      const k = fn?.id ?? "module";
      if (!identities.has(k)) identities.set(k, { name: n.name.replace(/^\{\s*|\s*\}$/g, "").split(/[,:\s]/)[0], line: n.line ?? null, via: n.callTarget });
    }
    if (!identities.size) continue;
    // destructured request fields with a constant default: `{ sessionId = "default" } = await req.json()`
    const fromRequest = new Map<string, string | null>();
    for (const n of nodes) {
      if (n.type !== "assignment" || !n.name) continue;
      const text = `${n.preview ?? ""} ${n.callTarget ?? ""}`;
      if (!REQUEST.test(text) && !/\.json\s*\(/.test(text)) continue;
      for (const m of n.name.matchAll(/([A-Za-z_$][\w$]*)\s*(?:=\s*(["'`][^"'`]*["'`]))?/g)) fromRequest.set(m[1], m[2] ?? null);
    }
    for (const n of nodes) {
      const callee = n.funcName ?? n.callTarget ?? "";
      const m = ACCESS.exec(callee);
      if (!m || !shared.has(m[1])) continue;
      const fn = fnOf(n);
      const id = identities.get(fn?.id ?? "module");
      if (!id) continue;
      // a returned or chained call keeps only its text (`return RESULTS.get("latest", {})`)
      const args = n.args?.length ? n.args : callsInText(n.value ?? n.preview ?? "").find((c) => c.callee === callee)?.args ?? [];
      const key = (args[0] ?? "").trim();
      if (!key || key.includes(id.name)) continue; // keyed by the identity: fine
      const lit = /^["'`][^"'`]*["'`]$/.test(key) || /(\?\?|\|\|)\s*["'`][^"'`]*["'`]\s*$/.test(key);
      const word = /^[A-Za-z_$][\w$]*$/.test(key) ? key : null;
      const keyKind: KeyedStateFinding["keyKind"] = lit ? "constant" : word && fromRequest.has(word) ? (fromRequest.get(word) ? "constant" : "request") : REQUEST.test(key) ? "request" : "other";
      if (keyKind === "other") continue;
      const shown = word && fromRequest.get(word) ? `${key} (from the request, defaulting to ${fromRequest.get(word)})` : key;
      const fnName = fn?.name ?? "<module>";
      if (out.some((o) => o.file === file && o.fn === fnName && o.state === m[1] && o.key === shown)) continue; // its get and its set: one finding
      out.push({ file, line: n.line ?? null, fn: fnName, state: m[1], key: shown, keyKind, identity: id });
    }
  }
  return out;
}

export function formatKeyedState(f: KeyedStateFinding): string {
  return `\`${f.state}\` (shared across requests) is keyed by \`${f.key}\` in ${f.fn} (${f.file}${f.line ? `:${f.line}` : ""}), while the verified identity \`${f.identity.name}\` (from \`${f.identity.via}\`, line ${f.identity.line ?? "?"}) is in scope: ${f.keyKind === "constant" ? "every caller shares one entry" : "a caller can name another caller's entry"}`;
}
