// THE PLAN's edits (2026-09-30). A plan changes by small, reviewable
// operations — never by rewriting the file — so every change is one line in
// the changelog and the revision counts them.
//
// Who may do what is the point of the mode:
//   - an AGENT (Claude through MCP) proposes: whatever it adds lands
//     `proposed`, and an agent's change to an AGREED item puts it back to
//     `proposed`, because an agreement a model can quietly edit is not one;
//     with the autonomous mode off it can never `agree`, and never promote a
//     rule into constraints.json;
//   - a HUMAN (the CLI, the Plan panel) may do all of it.
// 2026-12-08 (Ben: "when autonomous, I don't want to have to review or approve
// anything; I can just reject and change"): with the project's AUTONOMOUS mode
// on (autonomy.ts; a person turns it on), the caller passes `autonomous` and an
// agent's add, change, rename and agree LAND AGREED, marked `agreedBy:
// "agent"`, with the version a person last agreed kept in `agreedAs`. Nothing
// waits for a person; a person may still reject such an item (the agreed
// version comes back, or a new item is dropped) or edit it, which makes it
// theirs. 2026-12-21 (Ben: "the llm to have full control on planning … then
// once in there, work with it until we have a review"): with the mode on the
// plan's own steps are the agent's too: starting the plan, setting its
// objective, closing and reopening it, and closing, dropping or reopening its
// questions, each recorded as the agent's. Promoting a rule is the agent's in
// the CLI (plan_promote.ts). A rule already in force stays a person's to
// change or take away (autonomy.ts).
// A batch applies whole or not at all: the result is validated (caps
// included) before anything is written, and a refusal says why.

import type { Plan, PlanActor, PlanChange, PlanSection } from "../shared/plan_types.ts";
import { OBJECTIVE_QUESTION, PLAN_CAPS, PLAN_SECTIONS, planItemId } from "../shared/plan_types.ts";
import { validatePlan, validateItem, emptyPlan } from "./plan_store.ts";
import { validateStore } from "./plan_store_items.ts";
import { renameSymbolRefs } from "./plan_affected.ts";
import { DECISION_OP_NAMES, applyDecisionOp, describeDecisionOp, parseDecisionOp, type DecisionOp } from "./plan_decisions.ts";

export type PlanOp =
  | { op: "set-objective"; text: string }
  | { op: "add"; section: PlanSection; item: Record<string, unknown> }
  | { op: "update"; section: PlanSection; id: string; fields: Record<string, unknown> }
  | { op: "drop"; section: PlanSection; id: string }
  | { op: "agree"; section: PlanSection; id: string }
  | { op: "rename"; section: PlanSection; from: string; to: string }
  /** 2026-10-01 — a db/cache modelled as a PROCESS becomes the store it is */
  | { op: "to-store"; id: string; reachedThrough?: string[]; kind?: string }
  /** 2026-10-01 — a FUNCTION was renamed: every place the plan names it follows */
  | { op: "rename-symbol"; from: string; to: string }
  /** 2026-10-01 — a person declines a proposal: a change to an AGREED item
   *  goes back to the agreed version (kept as `agreedAs`); a new item is dropped */
  | { op: "reject"; section: PlanSection; id: string }
  | { op: "close" } | { op: "reopen" }
  /** 2026-10-05 — a person closes a question (answered) or drops it (not
   *  needed), with an optional note; both are kept in `resolved`, reopenable */
  | { op: "close-question"; id: string; note?: string }
  | { op: "drop-question"; id: string; note?: string }
  | { op: "reopen-question"; id: string }
  /** 2026-10-06 — the decisions ledger and supersede (plan_decisions.ts) */
  | DecisionOp;

export const PLAN_OP_NAMES = ["set-objective", "add", "update", "drop", "agree", "rename", "to-store", "rename-symbol", "reject", "close", "reopen", "close-question", "drop-question", "reopen-question", ...DECISION_OP_NAMES] as const;
const isDecisionOp = (op: PlanOp): op is DecisionOp => (DECISION_OP_NAMES as readonly string[]).includes(op.op);

/** Parse an untrusted op (WS, MCP, the CLI). */
export function parsePlanOp(x: unknown): { ok: true; op: PlanOp } | { ok: false; error: string } {
  if (!x || typeof x !== "object" || Array.isArray(x)) return { ok: false, error: "an op must be an object" };
  if ((DECISION_OP_NAMES as readonly string[]).includes(String((x as any).op))) return parseDecisionOp(x as Record<string, unknown>);
  const o = x as Record<string, any>;
  if (!PLAN_OP_NAMES.includes(o.op)) return { ok: false, error: `op must be one of ${PLAN_OP_NAMES.join("|")}` };
  if (o.op === "set-objective") return typeof o.text === "string" ? { ok: true, op: { op: o.op, text: o.text } } : { ok: false, error: "set-objective needs text" };
  if (o.op === "close" || o.op === "reopen") return { ok: true, op: { op: o.op } };
  if (o.op === "close-question" || o.op === "drop-question" || o.op === "reopen-question") {
    if (typeof o.id !== "string" || !/^[\w.-]{1,40}$/.test(o.id)) return { ok: false, error: `${o.op} needs the question's id (q3)` };
    if (o.note !== undefined && (typeof o.note !== "string" || o.note.length > 300 || /[\r\n]/.test(o.note))) return { ok: false, error: "a note is one line of at most 300 characters" };
    if (o.op === "reopen-question") return { ok: true, op: { op: o.op, id: o.id } };
    return { ok: true, op: { op: o.op, id: o.id, ...(o.note?.trim() ? { note: o.note.trim() } : {}) } };
  }
  if (o.op === "rename-symbol") {
    return typeof o.from === "string" && o.from && typeof o.to === "string" && o.to && /^[A-Za-z_$][\w$.]*$/.test(o.to)
      ? { ok: true, op: { op: "rename-symbol", from: o.from, to: o.to } }
      : { ok: false, error: "rename-symbol needs from and to (the old and the new function name)" };
  }
  if (o.op === "to-store") {
    if (typeof o.id !== "string" || !o.id) return { ok: false, error: "to-store needs the process id" };
    if (o.reachedThrough !== undefined && !(Array.isArray(o.reachedThrough) && o.reachedThrough.every((x: unknown) => typeof x === "string"))) return { ok: false, error: "reachedThrough must be a list of names" };
    return { ok: true, op: { op: "to-store", id: o.id, ...(o.reachedThrough ? { reachedThrough: o.reachedThrough } : {}), ...(typeof o.kind === "string" ? { kind: o.kind } : {}) } };
  }
  if (!PLAN_SECTIONS.includes(o.section)) return { ok: false, error: `section must be one of ${PLAN_SECTIONS.join("|")}` };
  if (o.op === "add") return o.item && typeof o.item === "object" ? { ok: true, op: { op: "add", section: o.section, item: o.item } } : { ok: false, error: "add needs an item" };
  if (o.op === "rename") {
    return typeof o.from === "string" && o.from && typeof o.to === "string" && o.to
      ? { ok: true, op: { op: "rename", section: o.section, from: o.from, to: o.to } }
      : { ok: false, error: "rename needs from and to (the old and the new id)" };
  }
  if (typeof o.id !== "string" || !o.id) return { ok: false, error: `${o.op} needs the item's id` };
  if (o.op === "update") return o.fields && typeof o.fields === "object" ? { ok: true, op: { op: "update", section: o.section, id: o.id, fields: o.fields } } : { ok: false, error: "update needs fields" };
  return { ok: true, op: { op: o.op, section: o.section, id: o.id } };
}

/** The next free id in a section ("b3", "p2", "q4"). */
function nextId(plan: Plan, section: PlanSection): string {
  const prefix = { boundaries: "b", policies: "p", open: "q", flows: "f" }[section as string] ?? "x";
  // A closed question keeps its id: a new one must not reuse it.
  const used = new Set([...(plan[section] as any[]), ...(section === "open" ? plan.resolved ?? [] : [])].map((i) => planItemId(section, i)));
  let n = (plan[section] as any[]).length + 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

const describe = (op: PlanOp, id?: string) =>
  op.op === "set-objective" ? `objective: "${op.text}"`
  : op.op === "close" || op.op === "reopen" ? `${op.op}d the plan`
  : op.op === "rename" ? `rename ${op.section} ${op.from} → ${op.to}`
  : op.op === "to-store" ? `process ${op.id} → store ${op.id}`
  : op.op === "rename-symbol" ? `rename function ${op.from} → ${op.to} in the plan`
  : op.op === "close-question" || op.op === "drop-question" ? `${op.op === "close-question" ? "close" : "drop"} open ${op.id}${op.note ? ` — ${op.note}` : ""}`
  : op.op === "reopen-question" ? `reopen open ${op.id}`
  : isDecisionOp(op) ? describeDecisionOp(op)
  : `${op.op} ${op.section} ${id ?? (op as any).id}`;

export interface ApplyResult { plan?: Plan; error?: string; changes: string[] }

/** An item without the who-agreed bookkeeping: the version a person agreed to. */
const unmarked = (item: Record<string, unknown>): Record<string, unknown> => {
  const { agreedAs: _a, agreedBy: _b, ...rest } = item;
  return rest;
};

/** The words an agent's change in autonomous mode carries in the changelog. */
const AUTO_AGREED = "agreed by the agent: autonomous mode; a person may reject it";

/** Apply a batch of ops as `by`. Pure: the caller saves the result.
 *  `meta.autonomous`: the project's autonomous mode is on, so an agent's
 *  changes land agreed (see the header); ignored for a person. */
export function applyPlanOps(prior: Plan | null, ops: PlanOp[], by: PlanActor, now: Date = new Date(), meta: { who?: string; via?: PlanChange["via"]; autonomous?: boolean } = {}): ApplyResult {
  const auto = by === "agent" && meta.autonomous === true;
  if (!ops.length) return { error: "no ops", changes: [] };
  const first = ops[0];
  const changes: string[] = [];
  let plan: Plan;
  let rest = ops;
  if (prior) plan = structuredClone(prior);
  else if (first.op === "set-objective" && by === "agent" && !auto) {
    return { error: "a person starts a plan with its objective (plan init, or the Plan panel) — the objective is what everything else is measured against", changes: [] };
  } else if (first.op === "set-objective") {
    // A new plan begins with its objective, and the changelog says so.
    plan = emptyPlan(first.text);
    changes.push(auto ? `${describe(first)} (plan started by the agent: autonomous mode)` : describe(first));
    rest = ops.slice(1);
  } else return { error: "there is no plan yet — start one with an objective (plan init / set-objective)", changes: [] };
  // 2026-12-04 (plan feedback 8): every op is tried, and EVERY refusal is
  // reported with its place in the batch — a 31-op batch used to come back
  // three times, one error each. Still atomic: one refusal writes nothing.
  const offset = ops.length - rest.length;
  const errors: string[] = [];
  for (const [i, op] of rest.entries()) {
    const trial = structuredClone(plan);
    const ch: string[] = [];
    const err = applyOne(trial, op, by, ch, now, plan.revision + 1, auto);
    if (err) { errors.push(ops.length === 1 ? `${describe(op)}: ${err}` : `op ${i + offset + 1} (${describe(op)}): ${err}`); continue; }
    plan = trial;
    changes.push(...ch);
  }
  if (errors.length === 1 && ops.length === 1) return { error: errors[0], changes: [] };
  if (errors.length) return { error: `refused, nothing written — ${errors.length} of ${ops.length} op(s) failed:\n  ${errors.join("\n  ")}`, changes: [] };
  plan.revision += 1;
  const at = now.toISOString();
  const whoVia = by === "human" ? { ...(meta.who ? { who: meta.who } : {}), ...(meta.via ? { via: meta.via } : {}) } : {};
  plan.changelog = [...plan.changelog, ...changes.map((change) => ({ rev: plan.revision, at, by, ...whoVia, change }))].slice(-PLAN_CAPS.changelog);
  const invalid = validatePlan(plan);
  if (invalid) return { error: `refused, nothing written: ${invalid}`, changes: [] };
  return { plan, changes };
}

/** 2026-12-04 (plan feedback 10) — the fields that carry an item's WORDING:
 *  changing one leaves a quote that grounded the old wording behind. */
const WORDING = ["label", "serves", "text", "why", "primary", "protocol", "carries", "entry", "kind", "role", "from", "to"];

/** Close or drop an open question: it moves to `resolved` with when, who
 *  and why. A question something rests on is answered by its evidence first. */
function resolveQuestion(plan: Plan, id: string, state: "closed" | "dropped", by: PlanActor, now: Date, note?: string, auto = false): string | null {
  if (by !== "human" && !auto) return "only a person closes or drops a question — record what was found as a note on it, or as plan items, and the person closes it";
  const idx = plan.open.findIndex((q) => q.id === id);
  if (idx < 0) return (plan.resolved ?? []).some((q) => q.id === id) ? `${id} is already closed or dropped (reopen it first)` : `no open question ${id}`;
  const restingItems = ([] as Array<{ id?: string; tool?: string; assumes?: string[] }>)
    .concat(plan.processes, plan.boundaries, plan.stack, plan.threads, plan.policies, plan.stores ?? [], plan.principals ?? [], plan.flows ?? [], plan.modules ?? [])
    .filter((x) => x.assumes?.includes(id));
  const resting = restingItems.map((x) => x.id ?? x.tool);
  // 2026-10-12 (field review: a question with confirmed evidence could not be
  // closed, and the hint said "record its evidence") — a person closing a
  // question whose LATEST evidence is confirmed settles it: the items resting
  // on it stop assuming it, said in the record. Anything else names what is missing.
  const latest = plan.open[idx].evidence?.at(-1);
  let settled = "";
  if (resting.length) {
    if (state !== "closed" || latest?.result !== "confirmed") {
      return `${resting.join(", ")} assume${resting.length === 1 ? "s" : ""} ${id}, and ${state === "dropped" ? "dropping it would leave them resting on nothing" : latest ? `its latest evidence is ${latest.result ?? "not run yet"}` : "it has no evidence"} — ${state === "closed" ? "record a confirmed result for it, or " : ""}take it out of their \`assumes\` first`;
    }
    for (const it of restingItems) it.assumes = it.assumes!.filter((q) => q !== id);
    settled = `confirmed by its evidence; ${resting.join(", ")} no longer assume${resting.length === 1 ? "s" : ""} it`;
  }
  const [q] = plan.open.splice(idx, 1);
  const why = [note, settled].filter(Boolean).join(" — ");
  plan.resolved = [...(plan.resolved ?? []), { ...q, state, rev: plan.revision + 1, at: now.toISOString(), by, ...(why ? { note: why } : {}) }].slice(-PLAN_CAPS.resolved);
  return null;
}

function applyOne(plan: Plan, op: PlanOp, by: PlanActor, changes: string[], now: Date, rev: number = plan.revision + 1, auto = false): string | null {
  if (isDecisionOp(op)) {
    // an effect applies to THIS plan as a person; a dry run uses a copy
    const asPerson = (target: Plan, ch: string[]) => (eff: Record<string, unknown>) => {
      const p = parsePlanOp(eff);
      return p.ok ? applyOne(target, p.op, "human", ch, now) : p.error;
    };
    const tryEffects = (effects: Array<Record<string, unknown>>) => {
      const copy = structuredClone(plan);
      for (const e of effects) { const err = asPerson(copy, [])(e); if (err) return `${String(e.op)}: ${err}`; }
      return null;
    };
    return applyDecisionOp(plan, op, by, changes, now, asPerson(plan, changes), tryEffects, auto);
  }
  if (op.op === "close-question" || op.op === "drop-question") {
    const err = resolveQuestion(plan, op.id, op.op === "close-question" ? "closed" : "dropped", by, now, op.note, auto);
    if (!err) changes.push(describe(op));
    return err;
  }
  if (op.op === "reopen-question") {
    if (by !== "human" && !auto) return "only a person reopens a question";
    const idx = (plan.resolved ?? []).findIndex((q) => q.id === op.id);
    if (idx < 0) return `no closed or dropped question ${op.id}`;
    const { state: _s, rev: _r, at: _a, by: _b, note: _n, ...q } = plan.resolved![idx];
    plan.resolved!.splice(idx, 1);
    plan.open.push(q);
    changes.push(describe(op));
    return null;
  }
  if (op.op === "set-objective") {
    if (plan.objective === op.text) return null;
    // The objective is what every item is measured against, so it is a
    // person's to change. An agent's new objective is recorded as an open
    // question carrying its wording, for the person to take or drop; in
    // autonomous mode the agent sets it, recorded as the agent's.
    if (by === "agent" && !auto) {
      const id = nextId(plan, "open");
      plan.open.push({ id, text: `Proposed objective: ${op.text}` });
      changes.push(`proposed a new objective as ${id} (only a person changes it)`);
      return null;
    }
    plan.objective = op.text;
    changes.push(auto ? `${describe(op)} (set by the agent: autonomous mode)` : describe(op));
    // stating it answers the question that asked for it (2026-10-20, live run:
    // "What is this project for?" stayed open, counted on every prompt, after a
    // person had stated the objective). A PROPOSED objective is not touched:
    // adopting one (the inbox, the Plan panel) closes it with its own record.
    const asked = plan.open.filter((q) => q.text === OBJECTIVE_QUESTION).map((q) => q.id);
    const answered = asked.filter((id) => resolveQuestion(plan, id, "closed", by, now, `answered: ${auto ? "the agent" : "a person"} stated the objective`, auto) === null);
    if (answered.length) changes.push(`answered by the objective: ${answered.join(", ")}`);
    return null;
  }
  if (op.op === "close" || op.op === "reopen") {
    if (by !== "human" && !auto) return "only a person closes or reopens the plan (or the agent, in autonomous mode)";
    plan.closed = op.op === "close";
    changes.push(describe(op));
    return null;
  }
  if (op.op === "to-store") return processToStore(plan, op, by, changes, auto);
  if (op.op === "rename-symbol") {
    const n = renameSymbolRefs(plan, op.from, op.to);
    if (!n) return `the plan names no function "${op.from}"`;
    changes.push(`${describe(op)} (${n} reference${n === 1 ? "" : "s"} updated)`);
    return null;
  }
  // An optional section (stores, …) a plan written before it lacks.
  const list = ((plan as any)[op.section] ??= []) as any[];
  if (op.op === "rename") return renameItem(plan, op, by, changes, auto);
  if (op.op === "add") {
    // who agreed it is the ops' to record, never the payload's
    const item: any = unmarked({ ...op.item });
    if (op.section === "open") {
      if (!item.id) item.id = nextId(plan, "open");
      delete item.status;
    } else {
      if (!["stack", "processes", "threads", "stores", "principals", "modules"].includes(op.section) && !item.id) item.id = nextId(plan, op.section);
      // An agent proposes (in autonomous mode its item lands agreed, marked
      // as the agent's); only a person may add something already agreed.
      if (auto) { item.status = "agreed"; item.agreedBy = "agent"; }
      else if (by === "agent" || !item.status) item.status = "proposed";
      if (item.status === "promoted") return "an item cannot be added as promoted — promote it with `plan promote`";
    }
    const id = planItemId(op.section, item);
    if (list.some((i) => planItemId(op.section, i) === id)) return `"${id}" is already in ${op.section} — update it instead`;
    const bad = validateItem(op.section, item);
    if (bad) return bad;
    list.push(item);
    changes.push(`${describe(op, id)}${auto && op.section !== "open" ? ` (${AUTO_AGREED})` : ""}`);
    return null;
  }
  const idx = list.findIndex((i) => planItemId(op.section, i) === op.id);
  if (idx < 0) return `no "${op.id}" in ${op.section}`;
  const item = list[idx];
  if (op.op === "drop") {
    if (op.section === "open") {
      // 2026-10-05 — kept on the record as dropped, not deleted.
      const err = resolveQuestion(plan, op.id, "dropped", by, now);
      if (err) return err;
    } else {
      if (item.status === "promoted") return `a promoted rule lives in constraints.json now as ${item.constraintId ?? "a constraint"} — remove it with \`vibegraph-knowledge constraint remove ${item.constraintId ?? "<id>"}\``;
      item.status = "dropped";
    }
    changes.push(describe(op));
    return null;
  }
  if (op.op === "reject") {
    if (by !== "human" && !auto) return "only a person rejects a proposal";
    if (op.section === "open") return "a question is answered by dropping it";
    // what the agent agreed in autonomous mode a person may still reject
    const byAgent = item.status === "agreed" && item.agreedBy === "agent";
    if (item.status !== "proposed" && !byAgent) return `${op.id} is ${item.status}, not a proposal`;
    const what = byAgent ? "what the agent agreed for" : "the proposed change to";
    if (item.agreedAs) {
      // A change to an agreed item: the agreed version comes back.
      list[idx] = { ...unmarked(item.agreedAs), status: "agreed" };
      changes.push(`reject ${what} ${op.section} ${op.id} (back to the agreed version)`);
    } else {
      item.status = "dropped";
      delete item.agreedBy;
      changes.push(`reject ${byAgent ? "what the agent agreed: " : ""}${op.section} ${op.id} (dropped)`);
    }
    return null;
  }
  if (op.op === "agree") {
    if (by !== "human" && !auto) return "only a person agrees to a planned item — the agent proposes";
    if (op.section === "open") return "a question is answered by dropping it (and recording the answer as an item)";
    if (item.status === "promoted") return "already promoted";
    if (auto) {
      // the agent agrees in autonomous mode: marked as its, and the version a
      // person last agreed (if any) is kept, so a rejection brings it back
      if (item.status === "agreed") return null;
      item.status = "agreed";
      item.agreedBy = "agent";
      changes.push(`${describe(op)} (${AUTO_AGREED})`);
      return null;
    }
    item.status = "agreed";
    delete item.agreedAs;
    delete item.agreedBy;
    changes.push(describe(op));
    return null;
  }
  // update
  const fields = { ...op.fields };
  for (const k of ["id", "tool", "constraintId", "agreedAs", "agreedBy", "quoteBeforeEdit"]) delete (fields as any)[k];
  if ("status" in fields) {
    if (by === "agent") return "an agent cannot set a status — it proposes; a person agrees or drops";
    if (fields.status === "promoted") return "promote a rule with `plan promote`";
  }
  if (item.status === "promoted") return `a promoted rule lives in constraints.json now as ${item.constraintId ?? "a constraint"} — change it there: \`vibegraph-knowledge constraint ${by === "agent" ? "propose" : "edit"} ${item.constraintId ?? "<id>"} --check '<json>' --why "…"\` (\`constraint show ${item.constraintId ?? "<id>"}\` prints it)`;
  const next = { ...item, ...fields };
  // A new quote (or `groundedIn: null`) settles the grounding; rewording the
  // item under an old quote marks the quote as from before the edit.
  if ("groundedIn" in fields) delete next.quoteBeforeEdit;
  else if (typeof item.groundedIn === "string" && WORDING.some((k) => k in fields && JSON.stringify(item[k]) !== JSON.stringify((fields as any)[k]))) next.quoteBeforeEdit = rev;
  // An agreement a model can quietly edit is not one. The agreed version is
  // kept, so a person reviewing the change sees the diff and can reject it.
  const personAgreed = item.status === "agreed" && item.agreedBy !== "agent";
  if (auto && item.status !== "dropped") {
    // autonomous mode: the change lands agreed, as the agent's; the version a
    // person last agreed stays in agreedAs (a rejection brings it back)
    next.status = "agreed";
    next.agreedBy = "agent";
    if (personAgreed) next.agreedAs = unmarked(item);
  } else if (by === "agent" && item.status === "agreed") {
    next.status = "proposed";
    if (personAgreed) next.agreedAs = unmarked(item);
    delete next.agreedBy;
  } else if (by === "human" && item.agreedBy === "agent") {
    // a person editing what the agent agreed makes it theirs
    delete next.agreedBy;
    delete next.agreedAs;
  }
  const bad = validateItem(op.section, next);
  if (bad) return bad;
  list[idx] = next;
  // Say WHY an agreement went back to proposed, and which field did it.
  const changedFields = Object.keys(fields).filter((k) => JSON.stringify(item[k]) !== JSON.stringify((next as any)[k]));
  const note = auto && item.status !== "dropped" ? ` (${AUTO_AGREED})`
    : by === "agent" && item.status === "agreed" ? ` (was agreed — back to proposed: an agent changed ${changedFields.join(", ") || "it"}; a person agrees again)` : "";
  changes.push(`${describe(op)}${note}`);
  return null;
}

/** 2026-10-01 — rename an item and every reference to it: a process in the
 *  boundaries' ends and the threads' `process`, a tool in the boundaries'
 *  ends, a boundary in the threads' `b1:step`s, anything in the rules' and
 *  questions' `about` — so a thread's human name can change without
 *  re-keying the plan by hand. */
function renameItem(plan: Plan, op: Extract<PlanOp, { op: "rename" }>, by: PlanActor, changes: string[], auto = false): string | null {
  const list = plan[op.section] as any[];
  const item = list.find((i) => planItemId(op.section, i) === op.from);
  if (!item) return `no "${op.from}" in ${op.section}`;
  if (op.from === op.to) return "the new id is the old one";
  if (list.some((i) => planItemId(op.section, i) === op.to)) return `"${op.to}" is already in ${op.section}`;
  if (op.section === "stack") item.tool = op.to; else item.id = op.to;
  const bad = validateItem(op.section, item);
  if (bad) return bad;
  let refs = 0;
  const swap = (v: string) => { if (v === op.from) { refs++; return op.to; } return v; };
  if (op.section === "processes" || op.section === "stack" || op.section === "stores") {
    for (const b of plan.boundaries) { b.from = swap(b.from); b.to = swap(b.to); }
  }
  if (op.section === "processes") for (const t of plan.threads) if (t.process) t.process = swap(t.process);
  if (op.section === "processes") for (const f of plan.flows ?? []) for (const st of f.steps) st.process = swap(st.process);
  if (op.section === "stores") for (const f of plan.flows ?? []) for (const st of f.steps) if (st.zone.startsWith(`${op.from}/`)) { refs++; st.zone = `${op.to}${st.zone.slice(op.from.length)}`; }
  if (op.section === "modules") for (const p of plan.processes) if (p.uses) p.uses = p.uses.map(swap);
  if (op.section === "principals") {
    for (const p of plan.processes) if (p.runsAs) p.runsAs = swap(p.runsAs);
    for (const st of plan.stores ?? []) for (const z of st.zones ?? []) {
      if (z.writers) z.writers = z.writers.map(swap);
      if (z.readers) z.readers = z.readers.map(swap);
    }
  }
  if (op.section === "boundaries") {
    for (const t of plan.threads) t.primary = t.primary.map((s) => (s.startsWith(`${op.from}:`) ? (refs++, `${op.to}:${s.slice(op.from.length + 1)}`) : s));
  }
  if (op.section === "processes") for (const t of plan.stack) if (t.usedBy) t.usedBy = t.usedBy.map(swap);
  // a step placed on a process, tool or store (`@p-wave:…`) follows it
  if (op.section === "processes" || op.section === "stack" || op.section === "stores") {
    for (const t of plan.threads) t.primary = t.primary.map((s) => (s.startsWith(`@${op.from}:`) ? (refs++, `@${op.to}:${s.slice(op.from.length + 2)}`) : s));
  }
  // A store rename carries its zones' "store/zone" references too.
  const swapAbout = (a: string) => (op.section === "stores" && a.startsWith(`${op.from}/`) ? (refs++, `${op.to}${a.slice(op.from.length)}`) : swap(a));
  for (const x of [...plan.policies, ...plan.open] as Array<{ about?: string | string[] }>) {
    if (!x.about) continue;
    x.about = Array.isArray(x.about) ? x.about.map(swapAbout) : swapAbout(x.about);
  }
  // autonomous mode: a rename keeps the item's status (a proposed one lands agreed)
  if (auto && item.status === "proposed") { item.status = "agreed"; item.agreedBy = "agent"; }
  const demoted = !auto && by === "agent" && item.status === "agreed";
  if (demoted) { item.status = "proposed"; delete item.agreedBy; }
  changes.push(`${describe(op)}${refs ? ` (${refs} reference${refs === 1 ? "" : "s"} updated)` : ""}${demoted ? " (was agreed — back to proposed: an agent renamed it; a person agrees again)" : ""}`);
  return null;
}

const STORE_KIND_OF: Record<string, string> = { db: "database", cache: "cache" };

/** 2026-10-01 — a database / cache modelled as a PROCESS is a STORE: move it
 *  to `stores` under the same id (so every boundary pointing at it now points
 *  at the store), live again if it had been dropped. What it is reached
 *  through is given, or read off the plan: the tools its boundaries already
 *  name, else the planned tools whose role matches its kind. */
function processToStore(plan: Plan, op: Extract<PlanOp, { op: "to-store" }>, by: PlanActor, changes: string[], auto = false): string | null {
  const idx = plan.processes.findIndex((p) => p.id === op.id);
  if (idx < 0) return `no process "${op.id}"`;
  const p = plan.processes[idx];
  const viaBoundaries = plan.boundaries.filter((b) => b.from === op.id && plan.stack.some((t) => t.tool === b.to)).map((b) => b.to);
  const byRole = plan.stack.filter((t) => t.status !== "dropped" && t.role === p.kind).map((t) => t.tool);
  const reachedThrough = op.reachedThrough?.length ? op.reachedThrough : [...new Set([...viaBoundaries, ...byRole])];
  if (!reachedThrough.length) return `say what the code reaches it through: {"op":"to-store","id":"${op.id}","reachedThrough":["<sdk>","<data library or project module>"]}`;
  const kind = op.kind ?? STORE_KIND_OF[p.kind] ?? "other";
  const store: Record<string, unknown> = {
    id: p.id, kind, ...(p.label && p.label !== p.id ? { label: p.label } : {}), serves: p.serves ?? null, reachedThrough,
    ...(p.groundedIn !== undefined ? { groundedIn: p.groundedIn } : {}),
    // A dropped db process was dropped because it was never a process: as a
    // store it is live again, for a person to agree.
    status: auto ? "agreed" : p.status === "dropped" || by === "agent" ? "proposed" : p.status,
    ...(auto ? { agreedBy: "agent" } : {}),
  };
  const bad = validateStore(store);
  if (bad) return bad;
  plan.processes.splice(idx, 1);
  ((plan as any).stores ??= []).push(store);
  // a store is not a process: a tool it "used" is now what it is reached through
  for (const t of plan.stack) if (t.usedBy?.includes(op.id)) { t.usedBy = t.usedBy.filter((u) => u !== op.id); if (!t.usedBy.length) delete t.usedBy; }
  const owned = plan.threads.filter((t) => t.process === op.id);
  for (const t of owned) delete t.process;
  changes.push(`process ${op.id} is a store (${kind}, reached through ${reachedThrough.join(", ")})${owned.length ? `; ${owned.length} thread(s) it held no longer name a process` : ""}`);
  return null;
}
