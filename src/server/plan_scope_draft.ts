// Drafting the plan scope (2026-10-27, PLAN-M-PLANFLOW C1): one model call,
// shown the same facts a Brief is written from (brief_facts.ts: the plan with
// its boundaries, stores and zones, ratified software specs, stated rules,
// stated groups, the topology, the map's boxes and edges, the project's docs),
// plus the objective, the description and the ratified Brief's lines. Every
// line cites ids it was shown; an unshown citation is dropped, a line left
// with none is INFERRED. A planned-item id the plan does not hold is dropped.
// The scope's agreed lines are shown as settled: a draft adds what is missing.

import type { ArchModelRecord } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import { SCOPE_KINDS, SCOPE_LIMITS, type PlanScope, type ScopeKind } from "../shared/plan_scope_types.ts";
import { briefInputs } from "./brief_inputs.ts";
import { hash16, type BriefFacts } from "./brief_facts.ts";
import { loadBrief } from "./brief_store.ts";
import { loadPlan } from "./plan_store.ts";
import { buildableIds } from "./stage_area.ts";
import { replyObject } from "./json_reply.ts";
import type { DraftedLines } from "./plan_scope_store.ts";

/** A project with no code has no map yet: the facts are the plan, specs, rules and docs alone. */
const NO_MAP: ArchModelRecord = { version: "1", nodes: [], edges: [], groups: [], notes: ["no code yet"] } as unknown as ArchModelRecord;

/** The facts a scope cites: the Brief's pack, the description and the ratified Brief's lines. */
export function scopeFacts(root: string, model: ArchModelRecord | null): { facts: BriefFacts; plan: Plan | null; extra: string[] } {
  const facts = briefInputs(root, model ?? NO_MAP).facts;
  const plan = loadPlan(root);
  const cites = new Map(facts.cites);
  const extra: string[] = [];
  const description = plan?.description?.trim();
  if (description && !cites.has("plan:description")) { cites.set("plan:description", description); extra.push(`plan:description: ${description.slice(0, 600)}`); }
  const ratified = loadBrief(root).ratified?.spec;
  if (ratified) {
    for (const part of ["function", "method", "feature"] as const) {
      ratified[part].forEach((l, i) => { const id = `brief:${part}:${i + 1}`; cites.set(id, l.text); extra.push(`${id}: ${l.text}`); });
    }
  }
  return { facts: { ...facts, cites }, plan, extra };
}

export function buildScopePrompt(facts: BriefFacts, extra: string[], plan: Plan | null, scope: PlanScope | null, guidance?: string): string {
  const agreed = (scope?.lines ?? []).filter((l) => l.status === "agreed");
  const ids = [...buildableIds(plan).entries()].map(([id, kind]) => `${id} (${kind})`);
  const L = [
    "You are drafting the PLAN SCOPE of a project, before its roadmap: what is IN scope, what is OUT, what DONE means and what the work ASSUMES.",
    "Below are FACTS VibeGraph holds about the project at zero cost: the plan (its processes and where they live, boundaries and the keys they carry, stores, zones and who may write them), ratified software specs, stated rules, stated groups, the topology, the code's map, the project's docs. They are the only evidence you may cite.",
    "",
    "RULES: a line that breaks one is refused or marked, never kept as written:",
    "- `in`: something that will be built, in words a person recognises. When it builds planned items, name their ids in `plan`.",
    "- `out`: something this work will not do, said so nobody builds it by accident. Name planned items it excludes in `plan`.",
    "- `done-when`: an observable end a person or a check can confirm (a page shows it, a test passes, a stated rule's check passes). Never a feeling.",
    "- `assumes`: what the work rests on that the facts do not establish. A ratified spec's UNKNOWN, or an open question, is an `assumes` line, never an `in` line.",
    "- Every line CITES ids from the facts (or the extra ids below). A line with no valid citation is marked INFERRED.",
    "- A tool can do only what its ratified spec says: an `in` line needing an operation the spec does not list is `assumes`, citing the spec.",
    "- A line that moves data across a boundary or into a zone names it (cite the plan boundary or zone) and keeps to who may write it.",
    "- No `in` line may contradict a stated rule; cite the rule where it shapes a line.",
    `- At most ${SCOPE_LIMITS.in} in, ${SCOPE_LIMITS.out} out, ${SCOPE_LIMITS["done-when"]} done-when, ${SCOPE_LIMITS.assumes} assumes lines, each under ${SCOPE_LIMITS.text} characters, plain words.`,
    "- Never invent a component, a tool or a guarantee the facts and the description do not show; list what you could not settle in `omitted`.",
    "",
  ];
  if (agreed.length) L.push("AGREED LINES (a person agreed these: do not repeat or contradict them; add only what is missing):", ...agreed.map((l) => `- ${l.kind}: ${l.text}`), "");
  if (guidance) L.push(`The person asks: ${guidance.slice(0, 400)}`, "");
  if (ids.length) L.push(`PLANNED ITEM IDS (for \`plan\`): ${ids.join(", ")}`, "");
  if (extra.length) L.push("EXTRA CITABLE IDS", ...extra, "");
  L.push("FACTS", facts.text, "",
    "Answer with ONE JSON object and nothing else:",
    '{ "lines": [ { "kind": "in|out|done-when|assumes", "text": "…", "cites": ["…"], "plan": ["<planned item id>"] } ], "omitted": ["what you could not settle, and why"] }');
  return L.join("\n");
}

/** The reply through the gate: shape, limits, citations, planned ids. */
export function parseScopeReply(text: string, facts: BriefFacts, plan: Plan | null, meta: { model: string; agreed?: PlanScope["lines"] }): { draft: DraftedLines | null; error?: string } {
  let body: any;
  try { body = replyObject(text); } catch { return { draft: null, error: `the reply was not JSON: ${text.slice(0, 160)}` }; }
  const raw = Array.isArray(body?.lines) ? body.lines : null;
  if (!raw) return { draft: null, error: "the reply has no `lines`" };
  const refused: DraftedLines["refused"] = [];
  const known = buildableIds(plan);
  const seen = new Set((meta.agreed ?? []).filter((l) => l.status !== "dropped").map((l) => l.text.toLowerCase()));
  const counts = new Map<ScopeKind, number>((meta.agreed ?? []).filter((l) => l.status !== "dropped").reduce((m, l) => m.set(l.kind, (m.get(l.kind) ?? 0) + 1), new Map<ScopeKind, number>()));
  const lines: DraftedLines["lines"] = [];
  for (const [i, r] of raw.entries()) {
    const kind = r?.kind as ScopeKind;
    const t = typeof r?.text === "string" ? r.text.trim().replace(/\s+/g, " ") : "";
    const item = `lines[${i}]`;
    if (!SCOPE_KINDS.includes(kind)) { refused.push({ item, reason: `kind must be ${SCOPE_KINDS.join("|")}` }); continue; }
    if (!t) { refused.push({ item, reason: "no text" }); continue; }
    if (t.length > SCOPE_LIMITS.text) { refused.push({ item, reason: `over ${SCOPE_LIMITS.text} characters` }); continue; }
    if (seen.has(t.toLowerCase())) { refused.push({ item, reason: "repeats a line the scope already holds" }); continue; }
    if ((counts.get(kind) ?? 0) >= SCOPE_LIMITS[kind]) { refused.push({ item, reason: `more than ${SCOPE_LIMITS[kind]} "${kind}" lines` }); continue; }
    const asked = Array.isArray(r?.cites) ? r.cites.filter((c: unknown): c is string => typeof c === "string") : [];
    const cites = [...new Set(asked.filter((c: string) => facts.cites.has(c)))].slice(0, SCOPE_LIMITS.cites) as string[];
    const dropped = asked.filter((c: string) => !facts.cites.has(c));
    const planAsked = Array.isArray(r?.plan) ? r.plan.filter((p: unknown): p is string => typeof p === "string") : [];
    const planIds = [...new Set(planAsked.filter((p: string) => known.has(p)))].slice(0, SCOPE_LIMITS.plan) as string[];
    for (const p of planAsked.filter((x: string) => !known.has(x))) refused.push({ item: `${item}.plan`, reason: `${p} is not a planned item` });
    seen.add(t.toLowerCase());
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    lines.push({ kind, text: t, cites, ...(planIds.length ? { plan: planIds } : {}), ...(dropped.length ? { dropped } : {}) });
  }
  if (!lines.length) return { draft: null, error: `nothing in the reply survived the checks${refused.length ? `: ${refused.slice(0, 3).map((r) => `${r.item} ${r.reason}`).join("; ")}` : ""}` };
  const hashes: Record<string, string> = {}, basis: Record<string, string> = {};
  const codeHashes: DraftedLines["codeHashes"] = {}, anchors: DraftedLines["anchors"] = {};
  for (const c of new Set(lines.flatMap((l) => l.cites))) {
    const content = facts.cites.get(c) ?? "";
    hashes[c] = hash16(content);
    basis[c] = content.replace(/\s+/g, " ").slice(0, 160);
    const code = facts.code.get(c);
    if (code) codeHashes[c] = code;
    const a = facts.anchorAt?.(c);
    if (a) anchors[c] = a;
  }
  // what the model left out, then what the facts themselves left out (unconfirmed documents among them)
  const omitted = [...(Array.isArray(body?.omitted) ? body.omitted : []).filter((o: unknown): o is string => typeof o === "string").map((o: string) => o.slice(0, 300)), ...(facts.leftOut ?? [])].slice(0, 12);
  return { draft: { lines, hashes, basis, codeHashes, anchors, model: meta.model, refused, omitted } };
}
