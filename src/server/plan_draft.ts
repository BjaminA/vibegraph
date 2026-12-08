// DRAFTING a plan from documents (2026-09-30): the objective, the plan so far,
// every RATIFIED software spec, and the documents a person hands over go to a
// model once; it answers with plan operations, each item quoting what it came
// from. The same citation gate as a software spec: a quote not in the sources
// drops the item; no quote keeps it with `groundedIn: null` (INFERRED). Every
// item lands PROPOSED (applied as an agent). Pure: the CLI spends the tokens.
//
// 2026-10-06 (direction review M2) — a DIRECTION draft also may answer
// {"op":"objective","text","cite"} (it becomes the "Proposed objective: …"
// question a person adopts) and {"op":"name","id","label","cite"} (a name for
// an observed process). Both pass the same quote check.

import type { Plan, PlanActor, PlanSection } from "../shared/plan_types.ts";
import { PLAN_CAPS, PLAN_FIELD_LIMITS as L, PLAN_SECTIONS, STORE_KINDS } from "../shared/plan_types.ts";
import { draftAsStores, fillAbout } from "./plan_draft_shape.ts";
import type { SoftwareSpec } from "../shared/software_types.ts";
import { checkQuote, sourceSet, textSources, type Source } from "./sources.ts";
import { compactPlan } from "./plan_render.ts";
import { specHeadlines } from "./software_apply.ts";
import { STACK_ROLES } from "../shared/stack_taxonomy.ts";
import { applyPlanOps, type PlanOp } from "./plan_ops.ts";
import { jsonInReply } from "./json_reply.ts";

const MAX_OPS = 40;
const BUDGET = 50_000;

export function buildPlanDraftPrompt(plan: Plan, specs: SoftwareSpec[], docs: Array<{ ref: string; text: string }>, hint?: string): string {
  let room = BUDGET;
  const body = docs.map((d, i) => {
    const t = d.text.length > room ? `${d.text.slice(0, Math.max(0, room))}\n[… cut for length]` : d.text;
    room -= t.length;
    return `=== DOCUMENT ${i + 1}: ${d.ref} ===\n${t}`;
  }).join("\n\n");
  return [
    "You are drafting a HYPOTHETICAL plan for a project that does not exist yet (or a feature not built yet). Keep it MINIMAL and on its objective.",
    `Objective: ${plan.objective}`,
    "",
    "The plan so far:", compactPlan(plan),
    ...(specs.length ? ["", "Ratified software specs — build WITH these tools, using their operations and keeping their rules:", ...specs.map((s) => specHeadlines(s))] : []),
    "",
    "Answer with ONE JSON array of operations, nothing else. Each is {\"op\":\"add\",\"section\":…,\"item\":{…,\"cite\":\"…\"}}.",
    `Sections and item fields: processes {id, kind: frontend|backend|external_http|library|subprocess, label (≤ ${L.label}), serves, at, host}; stores {id, kind: ${STORE_KINDS.join("|")}, label, serves, reachedThrough: [the tool or client the code reaches it through]}; stack {tool, role: ${STACK_ROLES.filter((r) => r !== "unknown").join("|")}, why, usedBy: [process ids]}; boundaries {from, to, protocol (≤ ${L.protocol}), carries: [key names]}; threads {id ("POST /x", a function name), entry (route|cli|script|page|tool|test), process, serves, primary: [≤ ${PLAN_CAPS.primarySteps} primary steps, each ≤ ${L.step}; "b1:insert" names the boundary a step crosses; "@p-id:step" names the process, tool or store a step happens on]}; policies {text (≤ ${L.ruleText}), why, check (constraint grammar, or omit), about: [the ids it concerns]}; open {text, about: [the ids it concerns]}.`,
    "A database or a cache is a STORE, never a process. `at` is the code folder a process will live in (a path), or null while that is not decided; where it RUNS (a machine, a platform, \"beside the Wave host\") is `host`. Give every stack tool the processes that use it (`usedBy`), and every rule and question the items it is `about`.",
    "Every item carries `cite`: an EXACT quote (12–300 characters) copied from a document or from a spec's quotes above. Use `cite: null` for an item you infer — it will be labelled INFERRED. A quote that is not in them gets the item dropped.",
    `Every process and thread says which part of the objective it \`serves\`. Caps: ${PLAN_CAPS.processes} processes, ${PLAN_CAPS.threads} threads, ${PLAN_CAPS.policies} rules — fewer is better. ${roomLine(plan)} Do not repeat what the plan already has.`,
    ...(hint ? [`The person adds: ${hint}`] : []),
    "",
    body,
  ].join("\n");
}

/** 2026-12-04 (plan feedback 9) — what each capped section can still take. */
export function planRoom(plan: Plan): Record<"processes" | "threads" | "policies" | "boundaries" | "stack", number> {
  const left = (s: "processes" | "threads" | "policies" | "boundaries" | "stack") => Math.max(0, PLAN_CAPS[s] - (plan[s] as Array<{ status?: string }>).filter((x) => x.status !== "dropped").length);
  return { processes: left("processes"), threads: left("threads"), policies: left("policies"), boundaries: left("boundaries"), stack: left("stack") };
}
export function roomLine(plan: Plan): string {
  const r = planRoom(plan);
  return `Room left in this plan: ${r.policies} rules, ${r.threads} threads, ${r.processes} processes, ${r.boundaries} boundaries, ${r.stack} tools — an item over a cap is refused.`;
}

export function parsePlanDraftReply(text: string): { ops?: unknown[]; error?: string } {
  const r = jsonInReply(text, "array");
  return r.error ? { error: r.error === "the reply's JSON is not an array" ? "the reply is not a JSON array of operations" : r.error } : { ops: r.value };
}

/** Apply a gated draft item by item (2026-10-20, live run: one principle the
 *  plan's validator refused — `check: null`, then a two-sentence text —
 *  refused the WHOLE draft, "nothing written", and the session paid for four
 *  drafts to land one). An item the plan refuses is dropped with its reason;
 *  the rest land together in one revision. */
export function applyDraftOps(plan: Plan, ops: PlanOp[], by: PlanActor, now: Date = new Date(), autonomous = false): { plan?: Plan; applied: PlanOp[]; refused: string[] } {
  const applied: PlanOp[] = [];
  const refused: string[] = [];
  let trial = plan;
  for (const op of ops) {
    const r = applyPlanOps(trial, [op], by, now, { autonomous });
    if (r.error || !r.plan) {
      // name the item by what it says ("add policies undefined: …" named nothing)
      const it = (op as { section?: string; item?: Record<string, unknown> });
      const said = String(it.item?.text ?? it.item?.id ?? it.item?.tool ?? "").slice(0, 70);
      refused.push(`${it.section ?? op.op}${said ? ` "${said}${said.length >= 70 ? "…" : ""}"` : ""}: ${(r.error ?? "refused").replace(/^\w+ \w+ [^:]*: /, "")}`);
      continue;
    }
    applied.push(op);
    trial = r.plan;
  }
  if (!applied.length) return { applied, refused };
  const all = applyPlanOps(plan, applied, by, now, { autonomous });
  return { plan: all.plan ?? trial, applied, refused };
}

/** The gate: verified quotes become `groundedIn`; fabricated ones drop the op. */
export function gatePlanDraft(rawOps: unknown[], sourceTexts: ReadonlyArray<string | Source>): { ops: PlanOp[]; dropped: string[]; inferred: string[] } {
  // 2026-10-27: the one matcher (sources.ts); a plain text is a document, and
  // each kept quote records the sources it was found in (`groundedBy`)
  const shown = sourceSet(sourceTexts.map((s, i) => (typeof s === "string" ? textSources([{ ref: String(i + 1), text: s }], "doc")[0] : s)).filter(Boolean));
  const found = (quote: string) => { const c = checkQuote(shown, quote, { min: 12 }); return c.ok ? c.sources : null; };
  const ops: PlanOp[] = [];
  const dropped: string[] = [];
  const inferred: string[] = [];
  for (const raw of rawOps.slice(0, MAX_OPS)) {
    const o = raw as { op?: string; section?: string; item?: Record<string, unknown>; text?: unknown; id?: unknown; label?: unknown; cite?: unknown };
    if (o?.op === "objective" || o?.op === "name") {
      const text = String(o.op === "objective" ? o.text ?? "" : o.label ?? "").trim();
      const where = o.op === "objective" ? "the objective" : `a name for ${String(o.id)}`;
      if (!text || text.includes("\n") || text.length > (o.op === "objective" ? PLAN_CAPS.objective : 80) || (o.op === "name" && typeof o.id !== "string")) { dropped.push(`${where} — not one usable line`); continue; }
      let cited: string | null = null;
      let by: string[] | null = null;
      if (typeof o.cite === "string" && o.cite.trim()) {
        by = found(o.cite);
        if (!by) { dropped.push(`${where} — its quote is not in the documents ("${o.cite.slice(0, 80)}")`); continue; }
        cited = o.cite.trim().slice(0, 200);
      } else inferred.push(where);
      if (o.op === "objective") ops.push({ op: "add", section: "open", item: { text: `Proposed objective: ${text}${cited ? ` (cited: "${cited}")` : " (INFERRED — no quote)"}`.slice(0, PLAN_CAPS.question) } });
      else ops.push({ op: "update", section: "processes", id: String(o.id), fields: { label: text, groundedIn: cited, ...(by ? { groundedBy: by.slice(0, 8) } : {}) } });
      continue;
    }
    if (o?.op !== "add" || !PLAN_SECTIONS.includes(o.section as PlanSection) || !o.item || typeof o.item !== "object") { dropped.push(`not an add operation: ${JSON.stringify(raw).slice(0, 80)}`); continue; }
    // `null` on an optional field means "none" (a model writes `"check": null`
    // for a principle nothing can check; the validator wants it absent)
    const { cite, status: _s, ...item } = Object.fromEntries(Object.entries(o.item as Record<string, unknown>).filter(([, v]) => v !== null)) as Record<string, unknown>;
    const name = String(item.id ?? item.tool ?? item.text ?? "?").slice(0, 60);
    const where = `${o.section} ${name}`;
    let groundedIn: string | null = null;
    let by: string[] | null = null;
    if (typeof cite === "string" && cite.trim()) {
      by = found(cite);
      if (!by) { dropped.push(`${where} — its quote is not in the documents ("${cite.slice(0, 80)}")`); continue; }
      groundedIn = cite.trim().slice(0, 400);
    } else if (o.section !== "open") inferred.push(where); // a question claims nothing
    ops.push({ op: "add", section: o.section as PlanSection, item: o.section === "open" ? item : { ...item, groundedIn, ...(by ? { groundedBy: by.slice(0, 8) } : {}) } });
  }
  return { ops, dropped, inferred };
}

/** A model's reply, read through the gate into the plan (shared by `plan draft`
 *  and the Plan panel's "Suggest the objective", 2026-10-26): the plan to save
 *  and what to say, or why nothing was written. Saving is the caller's. */
export function planDraftOutcome(plan: Plan, reply: string, sourceTexts: ReadonlyArray<string | Source>, opts: { autonomous?: boolean } = {}): { plan: Plan; lines: string[] } | { error: string } {
  const p = parsePlanDraftReply(reply);
  if (p.error) return { error: p.error };
  const g = gatePlanDraft(p.ops ?? [], sourceTexts);
  if (!g.ops.length) return { error: `nothing to add: every operation was refused:\n${g.dropped.map((d) => `  dropped: ${d}`).join("\n")}` };
  // 2026-12-04 (plan feedback 2, 6): a db/cache "process" lands as the store it
  // is; a rule or question naming planned items is placed on them
  const shaped = draftAsStores(plan, g.ops);
  const ops = fillAbout(plan, shaped.ops);
  // item by item: one item the plan refuses is dropped and named, never the whole draft
  // 2026-12-08: in autonomous mode the drafted items land agreed, the agent's (plan_ops.ts)
  const r = applyDraftOps(plan, ops, "agent", new Date(), opts.autonomous === true);
  if (!r.plan) return { error: `nothing written: the plan refused every item:\n${r.refused.map((x) => `  refused: ${x}`).join("\n")}` };
  return {
    plan: r.plan,
    lines: [
      opts.autonomous ? `plan rev ${r.plan.revision}: ${r.applied.length} item(s) agreed by the agent (autonomous mode): reject what does not belong in the Plan panel or with \`plan review --reject\`` : `plan rev ${r.plan.revision}: ${r.applied.length} item(s) proposed: agree each in the Plan panel or with \`plan agree\``,
      `citation gate: ${g.dropped.length} dropped (quote not in the documents or specs), ${g.inferred.length} inferred (no quote)`,
      ...g.dropped.map((d) => `  dropped: ${d}`), ...g.inferred.map((d) => `  inferred: ${d}`),
      ...shaped.notes.map((n) => `  note: ${n}`),
      ...(r.refused.length ? [`the plan refused ${r.refused.length} item(s) (the rest were written):`, ...r.refused.map((x) => `  refused: ${x}`)] : []),
    ],
  };
}
