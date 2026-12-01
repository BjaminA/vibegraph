// Drafting a SOFTWARE SPEC from a tool's documents (2026-09-30) — the prompt,
// the reply parser, and the CITATION GATE that decides what a model's draft
// may keep. The rule is the architecture proposals' (arch_propose.ts): every
// claim quotes what it was shown.
//   - a quote that is NOT in the sources → the item is DROPPED (a fabricated
//     citation is worse than none: it looks like evidence);
//   - an item with no quote (null) → KEPT and labelled INFERRED, so the person
//     ratifying sees which parts are the model's own knowledge.
// Quotes are matched after normalising whitespace, case, markdown and
// typographic punctuation — never paraphrase. Pure: text in, spec out.

import type { SoftwareSpec, SoftwareSource, SoftwareRule } from "../shared/software_types.ts";
import { SOFTWARE_CAPS } from "../shared/software_types.ts";
import { STACK_ROLES } from "../shared/stack_taxonomy.ts";
import { isSafeTool } from "./software_store.ts";
import { jsonInReply } from "./json_reply.ts";
import { ARG_ROLES, methodOf, parseOpRoles } from "./software_roles.ts";
import { checkQuote, normalizeForCite, sourceSet, textSources } from "./sources.ts";

const CHECK_VERBS = ["callers-only", "import-only", "calls-through", "payload-keys", "guards", "not-in-loop", "handles-failure", "annotated", "co-changes"];
const SOURCE_BUDGET = 60_000;

/** A web page to readable text: scripts and styles out, tags to breaks. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|pre|section|article|br)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
}

/** What a quote and a source are compared as: the one form every quote gate
 *  uses (2026-10-27, moved to sources.ts, PLAN-M-PLANFLOW C2). */
export { normalizeForCite };

export function buildSpecPrompt(tool: string, sources: Array<{ ref: string; text: string }>, hint?: string): string {
  let room = SOURCE_BUDGET;
  const docs = sources.map((s, i) => {
    const t = s.text.length > room ? `${s.text.slice(0, Math.max(0, room))}\n[… cut for length]` : s.text;
    room -= t.length;
    return `=== SOURCE ${i + 1}: ${s.ref} ===\n${t}`;
  }).join("\n\n");
  return [
    `You are writing a SOFTWARE SPEC for "${tool}" from its documentation, for a tool that plans and checks code built on it.`,
    "Use ONLY the sources below. Every item carries `cite`: an EXACT quote copied from a source (12–300 characters, verbatim, no paraphrase, no ellipsis inside).",
    "An item the sources do not state may be included only with `cite: null` — it will be shown as INFERRED. A quote that is not in the sources gets the item dropped.",
    "Be minimal: the operations a developer calls, the states things move through (or the options to choose between), the permissions it needs, and the RULES a developer must follow (with why). No marketing.",
    "Mark as `core: true` the few rules (at most 8) that every piece of work on this tool must keep — they are what a coding session is always told; the rest are read on demand.",
    "Record as `unknowns` the questions a developer would need answered that the sources do NOT answer (a version, whether a feature is supported, a limit) — so nobody assumes. Unknowns carry no quote.",
    "A `states` entry is kind \"sequence\" (values a thing moves through, in order) or \"choice\" (options to pick one of).",
    `role is one of: ${STACK_ROLES.filter((r) => r !== "unknown" && r !== "runtime").join(", ")} ("platform" = a backend platform SDK; "db"; "queue"; "http-client"; "model-api"…).`,
    `A rule may carry a check in this grammar, or null: ${CHECK_VERBS.join(", ")} — e.g. {"rule":"calls-through","target":"*.GetBlob","through":"{wait_ready}"}, {"rule":"callers-only","target":"*.PutBlob","files":["{blob_module}"]}. Spell the tool's own API call as "*.Name" (that method on any receiver); write the PROJECT's names as {placeholders}.`,
    "Give a check ONLY when it proves the rule. A check that proves less than the rule says (e.g. that some keys are passed, when the rule is about exactly one of something) gives a false pass, which is worse than no check. A check's target must be one of the tool's own operations.",
    "On an operation, give `args` only for an argument the docs say is run, parsed, requested, opened, rendered or redirected to (its index, or an option's key), `callback` only when the operation registers a function the tool later calls with values someone else chose, and `guards` only when calling it is the documented way to authenticate a caller (auth) or make an argument safe. Leave them out otherwise.",
    "Reply with ONE JSON object, nothing else:",
    `{"tool":"${tool}","vendor":"…","role":"…","definition":"one or two sentences","definitionCite":"…",`,
    ` "identity":{"packages":["npm/pip/crate names that mean this tool"],"calls":["API names"]},`,
    ` "operations":[{"name":"…","does":"read|write|call|subscribe|admin","on":"what it acts on","cite":"…","args":[{"arg":0,"role":"${ARG_ROLES.join("|")}"}],"callback":{"arg":2,"caller":"who fills the callback's parameters (e.g. a language model, a network client)","trust":"untrusted|operator|trusted"},"guards":["auth|<a role it makes safe>"]}],`,
    ` "states":[{"of":"…","kind":"sequence|choice","values":["…"],"cite":"…"}],`,
    ` "permissions":[{"name":"…","for":"…","cite":"…"}],`,
    ` "rules":[{"id":"s1","text":"one line","why":"the reason (may be longer)","core":true,"cite":"…","check":null}],`,
    ` "unknowns":[{"id":"u1","question":"…","mattersFor":"…"}]}`,
    `Caps: ${SOFTWARE_CAPS.operations} operations, ${SOFTWARE_CAPS.states} states, ${SOFTWARE_CAPS.permissions} permissions, ${SOFTWARE_CAPS.rules} rules (at most ${SOFTWARE_CAPS.core} core), ${SOFTWARE_CAPS.unknowns} unknowns; a rule's text ≤ ${SOFTWARE_CAPS.line} characters, its why ≤ ${SOFTWARE_CAPS.why}.`,
    ...(hint ? [`The person adds: ${hint}`] : []),
    "",
    docs,
  ].join("\n");
}

/** The JSON object in a reply (bare, fenced, or among prose), or the reason
 *  there is none — string-aware, since a spec quotes docs full of fences. */
export function parseSpecReply(text: string): { value?: any; error?: string } {
  return jsonInReply(text, "object");
}

/** How much of a spec its documents back (2026-10-20, the live setup run): a
 *  3 KB marketing README left 18 of 58 items with no quote, and a hosting
 *  provider's page drafted for a database driver left 20 of 57, while the
 *  specs drawn from full READMEs had 1–2. A quarter or more uncited = the
 *  source is thin, and a person ratifying should know it before, not after.
 *  An item a person wrote (`by: "human"`) is their read, never "inferred". */
export function specCoverage(spec: Pick<SoftwareSpec, "operations" | "states" | "permissions" | "rules">): { items: number; inferred: number; thin: boolean } {
  const all = [...spec.operations, ...spec.states, ...spec.permissions, ...spec.rules] as Array<{ cite?: string | null; by?: string }>;
  const inferred = all.filter((x) => !x.cite && x.by !== "human").length;
  return { items: all.length, inferred, thin: all.length >= 4 && inferred * 4 >= all.length };
}

/** The one sentence every surface says about a thin spec. */
export function thinSpecNote(tool: string, c: { items: number; inferred: number }): string {
  return `${c.inferred} of ${c.items} items in ${tool}'s spec have no quote in its documents (${Math.round((100 * c.inferred) / c.items)}%) — the source is thin: re-draft from a fuller page (the API reference for what this project calls) before ratifying`;
}

const str = (x: unknown, max: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null);

/** Apply the citation gate and the shape rules; the result is a DRAFT. */
export function gateSpec(raw: any, tool: string, sources: SoftwareSource[], texts: string[], draftedBy: string, now: Date = new Date()): { spec?: SoftwareSpec; error?: string; dropped: string[]; inferred: string[] } {
  const dropped: string[] = [];
  const inferred: string[] = [];
  if (!raw || typeof raw !== "object") return { error: "the reply is not an object", dropped, inferred };
  // 2026-10-27: the one matcher (sources.ts), over the tool's own pages
  const shown = sourceSet(textSources(texts.map((text) => ({ text })), "spec", tool));
  // → { keep, cite }: a verified quote, null (inferred), or refused.
  const judge = (where: string, c: unknown): { keep: boolean; cite: string | null } => {
    if (c === null || c === undefined || c === "") { inferred.push(where); return { keep: true, cite: null }; }
    const q = String(c).trim();
    const r = checkQuote(shown, q, { min: SOFTWARE_CAPS.citeMin });
    if (!r.ok && r.why === "short") { dropped.push(`${where} — its quote is too short to mean anything ("${q}")`); return { keep: false, cite: null }; }
    if (!r.ok) { dropped.push(`${where} — its quote is not in the sources ("${q.slice(0, 80)}")`); return { keep: false, cite: null }; }
    return { keep: true, cite: q.slice(0, SOFTWARE_CAPS.cite) };
  };

  const role = STACK_ROLES.includes(raw.role) && raw.role !== "unknown" ? raw.role : null;
  if (!role) return { error: `the draft's role "${String(raw.role)}" is not one of the stack roles`, dropped, inferred };
  const definition = str(raw.definition, SOFTWARE_CAPS.definition);
  if (!definition) return { error: "the draft has no definition", dropped, inferred };
  const def = judge("definition", raw.definitionCite);
  // A definition with a fabricated quote is kept, as INFERRED: the tool needs saying what it is.
  if (!def.keep) inferred.push("definition (its quote was refused)");

  const operations = (Array.isArray(raw.operations) ? raw.operations : []).slice(0, SOFTWARE_CAPS.operations).flatMap((o: any) => {
    const name = str(o?.name, 80);
    if (!name || !/^[\w .:/@<>{}\-]{1,80}$/.test(name)) return [];
    const does = ["read", "write", "call", "subscribe", "admin"].includes(o.does) ? o.does : "call";
    const j = judge(`operation ${name}`, o.cite);
    // 2026-10-23: its arguments' roles, a callback it registers, what it guards (software_roles.ts)
    return j.keep ? [{ name, does, ...(str(o.on, 80) ? { on: str(o.on, 80)! } : {}), ...(str(o.note, SOFTWARE_CAPS.line) ? { note: str(o.note, SOFTWARE_CAPS.line)! } : {}), ...parseOpRoles(o ?? {}), cite: j.cite }] : [];
  });
  const states = (Array.isArray(raw.states) ? raw.states : []).slice(0, SOFTWARE_CAPS.states).flatMap((s: any) => {
    const of = str(s?.of, 80);
    const values = Array.isArray(s?.values) ? s.values.map((v: unknown) => str(v, 40)).filter(Boolean) : [];
    if (!of || !values.length) return [];
    const j = judge(`states of ${of}`, s.cite);
    return j.keep ? [{ of, values, ...(s.kind === "choice" ? { kind: "choice" as const } : { kind: "sequence" as const }), cite: j.cite }] : [];
  });
  const permissions = (Array.isArray(raw.permissions) ? raw.permissions : []).slice(0, SOFTWARE_CAPS.permissions).flatMap((p: any) => {
    const name = str(p?.name, 80);
    if (!name) return [];
    const j = judge(`permission ${name}`, p.cite);
    return j.keep ? [{ name, ...(str(p.for, 80) ? { for: str(p.for, 80)! } : {}), cite: j.cite }] : [];
  });
  const packages = (Array.isArray(raw.identity?.packages) ? raw.identity.packages : []).filter((p: unknown) => isSafeTool(p)).slice(0, SOFTWARE_CAPS.packages);
  const calls = [...new Set([
    ...(Array.isArray(raw.identity?.calls) ? raw.identity.calls : []).map((c: unknown) => str(c, 80)).filter((c: string | null): c is string => !!c && /^[\w .:/@<>{}\-]{1,80}$/.test(c)),
    ...operations.map((o: { name: string }) => o.name),
  ])].slice(0, SOFTWARE_CAPS.operations);
  let n = 0;
  let core = 0;
  const rules: SoftwareRule[] = (Array.isArray(raw.rules) ? raw.rules : []).slice(0, SOFTWARE_CAPS.rules).flatMap((r: any) => {
    const text = str(r?.text, SOFTWARE_CAPS.line), why = str(r?.why, SOFTWARE_CAPS.why);
    if (!text || !why) return [];
    const id = `s${++n}`;
    const j = judge(`rule ${id} (${text.slice(0, 40)})`, r.cite);
    if (!j.keep) { n--; return []; }
    let check = r.check && typeof r.check === "object" && CHECK_VERBS.includes(r.check.rule) ? r.check : null;
    const off = check ? checkOffTarget(check, calls, packages) : null;
    if (off) { dropped.push(`the check on rule ${id} — ${off} (a check that proves less than its rule gives a false pass)`); check = null; }
    const isCore = r.core === true && core < SOFTWARE_CAPS.core;
    if (isCore) core++;
    return [{ id, text, why, ...(isCore ? { core: true } : {}), cite: j.cite, check }];
  });
  const unknowns = (Array.isArray(raw.unknowns) ? raw.unknowns : []).slice(0, SOFTWARE_CAPS.unknowns).flatMap((u: any, i: number) => {
    const question = str(u?.question, SOFTWARE_CAPS.why);
    return question ? [{ id: `u${i + 1}`, question, ...(str(u.mattersFor, SOFTWARE_CAPS.line) ? { mattersFor: str(u.mattersFor, SOFTWARE_CAPS.line)! } : {}) }] : [];
  });

  const spec: SoftwareSpec = {
    version: "1", tool, ...(str(raw.vendor, 80) ? { vendor: str(raw.vendor, 80)! } : {}), role,
    definition, definitionCite: def.keep ? def.cite : null,
    identity: { packages, calls },
    operations, states, permissions, rules, ...(unknowns.length ? { unknowns } : {}), sources,
    status: "draft", draftedBy, draftedAt: now.toISOString(),
    gate: { dropped, inferred },
  };
  return { spec, dropped, inferred };
}

/** Is a check aimed at the tool? Its target must be one of the tool's own
 *  operations (spelled `Name`, `*.Name` or `lib.Name`) or a project
 *  {placeholder}; an import-only's tool, one of its packages. The reason when
 *  it is not, else null. A check on something else (a CLI command, another
 *  library) cannot prove a rule about THIS tool's use. */
export function checkOffTarget(check: Record<string, unknown>, calls: string[], packages: string[]): string | null {
  const isPlaceholder = (v: string) => /^\{\w+\}$/.test(v);
  // 2026-10-23 (a field review: every check aimed at `*.query` was dropped):
  // an operation is named `Client.query` or `query(text)`, a target
  // `*.query`, so they are compared by METHOD, as the grammar's `*.Name` means
  const known = new Set(calls.flatMap((c) => [c, methodOf(c)]));
  if (check.rule === "import-only") {
    const t = String(check.tool ?? "");
    return isPlaceholder(t) || packages.includes(t) ? null : `its tool "${t}" is not one of the tool's packages`;
  }
  if (typeof check.target !== "string") return null;
  const t = check.target;
  if (isPlaceholder(t)) return null;
  return known.has(methodOf(t)) || known.has(t) ? null : `its target "${t}" is not one of the tool's operations`;
}

/** Re-check a spec's quotes against its saved sources (before ratifying, and
 *  after a person edits the file by hand). */
export function verifyQuotes(spec: SoftwareSpec, texts: Array<string | null>): string[] {
  const shown = sourceSet(textSources(texts.map((text) => ({ text })), "spec"));
  const bad: string[] = [];
  const check = (where: string, c: string | null) => { if (c !== null && !checkQuote(shown, c, { min: 1 }).ok) bad.push(where); };
  check("definition", spec.definitionCite);
  for (const o of spec.operations) check(`operation ${o.name}`, o.cite);
  for (const s of spec.states) check(`states of ${s.of}`, s.cite);
  for (const p of spec.permissions) check(`permission ${p.name}`, p.cite);
  for (const r of spec.rules) check(`rule ${r.id}`, r.cite);
  return bad;
}
