// Amending a stated rule (2026-10-01, from a real repo: "promoted rules can't
// be amended" — `plan edit` refuses a promoted rule, there was no command to
// change a constraint, and the CLAUDE.md block tells an agent not to edit
// .vibegraph/). So a rule had to be removed and restated, losing its id, or
// edited by hand with no record.
//
//   edit      a PERSON's change, applied at once, recorded field by field
//             (who, when, before → after, why) — the plan's changelog shape.
//   propose   an AGENT's change (MCP, `--as agent`, or any Claude Code run of
//             the CLI): stored beside the rule as a pending proposal, never
//             applied — the rule keeps gating as it stands until a person
//             accepts. A hook that blocks names this command.
//   accept    a person applies a proposal (recorded with its id);
//   reject    drops it.
//
// Every change and every proposal is validated as the WHOLE rule it would
// produce, through the same validateConstraintInput a new rule passes — a
// proposal that would leave a malformed rule is refused when made, not when
// accepted.

import type { Constraint, ConstraintInput } from "./constraint_store.ts";
import { loadConstraints, saveConstraints, validateConstraintInput } from "./constraint_store.ts";
import type { DecisionDoor } from "../shared/decision_door.ts";
import { inSessionAutonomous, whoDecidesText } from "./autonomy.ts";

export type ConstraintActor = "human" | "agent";
/** The editable fields; a field given replaces the old value whole. */
export interface ConstraintPatch {
  text?: string;
  scope?: ConstraintInput["scope"];
  note?: string;
  check?: unknown;
  checks?: unknown[];
}
/** `who` (2026-10-05): the person's name (src/server/person.ts), when a person made it;
 *  `via` (2026-10-26): the door the decision came through (src/shared/decision_door.ts). */
export interface ConstraintChange { at: string; by: ConstraintActor; who?: string; via?: DecisionDoor; field: string; before: unknown; after: unknown; why?: string; fromProposal?: string }
export interface ConstraintProposal { id: string; at: string; by: ConstraintActor; patch: ConstraintPatch; why: string }

export const CHANGES_KEPT = 20;
export const PROPOSALS_OPEN = 10;
const FIELDS: readonly (keyof ConstraintPatch)[] = ["text", "scope", "note", "check", "checks"];

/** The rule the patch would produce, validated whole; or the reason it cannot. */
function patched(c: Constraint, patch: ConstraintPatch): { next?: ConstraintInput; error?: string } {
  const given = FIELDS.filter((f) => patch[f] !== undefined);
  if (!given.length) return { error: `nothing to change — give one of ${FIELDS.map((f) => `--${f}`).join(", ")}` };
  const base: Record<string, unknown> = { kind: c.kind, text: c.text, scope: c.scope, ...(c.note ? { note: c.note } : {}), ...(c.policy ? { policy: c.policy } : {}), ...(c.check ? { check: c.check } : {}), ...(c.checks ? { checks: c.checks } : {}) };
  for (const f of given) base[f] = patch[f];
  // A single `check` given replaces every clause (a person re-scoping a rule
  // means the new clause, not the new one beside the old ones).
  if (patch.check !== undefined && patch.checks === undefined) delete base.checks;
  const v = validateConstraintInput(base);
  return v.ok ? { next: v.value } : { error: v.error };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** A PERSON's change, applied now and recorded. An agent is refused here — it proposes. */
export function editConstraint(root: string, id: string, patch: ConstraintPatch, opts: { by: ConstraintActor; who?: string; via?: DecisionDoor; why?: string; fromProposal?: string; now?: () => Date }):
  { constraint?: Constraint; changed?: string[]; error?: string } {
  if (opts.by !== "human") return { error: `an agent does not change a stated rule — it proposes the change (\`constraint propose\`), and ${whoDecidesText(inSessionAutonomous(root), "a person accepts it", "it is accepted (yours in autonomous mode, unless the rule is in force)")}` };
  const list = loadConstraints(root);
  const c = list.find((x) => x.id === id);
  if (!c) return { error: `no constraint ${id}` };
  const r = patched(c, patch);
  if (!r.next) return { error: `refused: ${r.error}` };
  const at = (opts.now?.() ?? new Date()).toISOString();
  const changes: ConstraintChange[] = [];
  const next = r.next as unknown as Record<string, unknown>;
  const cur = c as unknown as Record<string, unknown>;
  for (const f of ["text", "scope", "note", "check", "checks"]) {
    if (!same(cur[f], next[f])) changes.push({ at, by: opts.via === "autonomous" ? "agent" : "human", ...(opts.who ? { who: opts.who } : {}), ...(opts.via ? { via: opts.via } : {}), field: f, before: cur[f] ?? null, after: next[f] ?? null, ...(opts.why ? { why: opts.why } : {}), ...(opts.fromProposal ? { fromProposal: opts.fromProposal } : {}) });
  }
  if (!changes.length) return { error: `no change: ${id} already reads that way` };
  const updated: Constraint = { ...c, ...r.next, id: c.id, source: c.source, createdAt: c.createdAt };
  for (const f of ["note", "check", "checks"] as const) if (next[f] === undefined) delete (updated as unknown as Record<string, unknown>)[f];
  updated.changes = [...(c.changes ?? []), ...changes].slice(-CHANGES_KEPT);
  if (c.proposals) updated.proposals = c.proposals;
  list[list.indexOf(c)] = updated;
  saveConstraints(root, list);
  return { constraint: updated, changed: changes.map((x) => x.field) };
}

/** Why a rule takes no further proposal, or null. Asked by a caller before it
 *  spends a model call on one (rule_rewrite.ts). */
export function proposalsFull(root: string, c: Constraint): string | null {
  const open = c.proposals?.length ?? 0;
  if (open < PROPOSALS_OPEN) return null;
  return `${c.id} already has ${open} open proposals — ${whoDecidesText(inSessionAutonomous(root), "a person decides those first", "decide those first (autonomous mode; on a rule in force they stay a person's)")} (constraint show ${c.id})`;
}

function newProposal(c: Constraint, patch: ConstraintPatch, opts: { by: ConstraintActor; why: string; now?: () => Date }): ConstraintProposal {
  const n = Math.max(0, ...(c.proposals ?? []).map((p) => Number(p.id.slice(1)) || 0), ...(c.changes ?? []).map((ch) => Number(ch.fromProposal?.slice(1)) || 0)) + 1;
  return { id: `p${n}`, at: (opts.now?.() ?? new Date()).toISOString(), by: opts.by, patch, why: opts.why.trim().slice(0, 400) };
}

/** A change offered for a person to accept; the rule is untouched meanwhile. */
export function proposeConstraintEdit(root: string, id: string, patch: ConstraintPatch, opts: { by: ConstraintActor; why: string; now?: () => Date }):
  { proposal?: ConstraintProposal; error?: string } {
  if (!opts.why?.trim()) return { error: "a proposal says why (--why): the person deciding it needs the reason" };
  const list = loadConstraints(root);
  const c = list.find((x) => x.id === id);
  if (!c) return { error: `no constraint ${id}` };
  const r = patched(c, patch);
  if (!r.next) return { error: `refused: ${r.error}` };
  const full = proposalsFull(root, c);
  if (full) return { error: full };
  const open = c.proposals ?? [];
  const proposal = newProposal(c, patch, opts);
  c.proposals = [...open, proposal];
  saveConstraints(root, list);
  return { proposal };
}

/** A new attempt takes an open proposal's place, because a person asked for one.
 *  The history says REVISED, not rejected: nobody turned the change down. The
 *  count of open proposals does not grow, so a full rule can still be revised. */
export function reviseConstraintProposal(root: string, id: string, pid: string, patch: ConstraintPatch, opts: { by: ConstraintActor; why: string; who?: string; via?: DecisionDoor; now?: () => Date }):
  { proposal?: ConstraintProposal; error?: string } {
  if (!opts.why?.trim()) return { error: "a proposal says why (--why): the person deciding it needs the reason" };
  const list = loadConstraints(root);
  const c = list.find((x) => x.id === id);
  if (!c) return { error: `no constraint ${id}` };
  const old = c.proposals?.find((p) => p.id === pid);
  if (!old) return { error: `${id} has no open proposal ${pid} (constraint show ${id})` };
  const r = patched(c, patch);
  if (!r.next) return { error: `refused: ${r.error}` };
  const proposal = newProposal(c, patch, opts);
  c.proposals = c.proposals!.map((p) => (p === old ? proposal : p));
  c.changes = [...(c.changes ?? []), { at: proposal.at, by: "human" as const, ...(opts.who ? { who: opts.who } : {}), ...(opts.via ? { via: opts.via } : {}), field: "proposal", before: old.patch, after: patch, why: `asked for a revision of ${pid} (proposed by ${old.by}), now ${proposal.id}: ${proposal.why}`, fromProposal: pid }].slice(-CHANGES_KEPT);
  saveConstraints(root, list);
  return { proposal };
}

/** A person decides a proposal: accept applies it (recorded with its id), reject drops it. */
export function decideConstraintProposal(root: string, id: string, pid: string, accept: boolean, opts: { now?: () => Date; who?: string; via?: DecisionDoor } = {}):
  { constraint?: Constraint; error?: string } {
  const list = loadConstraints(root);
  const c = list.find((x) => x.id === id);
  if (!c) return { error: `no constraint ${id}` };
  const p = (c.proposals ?? []).find((x) => x.id === pid);
  if (!p) return { error: `${id} has no open proposal ${pid} (constraint show ${id})` };
  if (accept) {
    const r = editConstraint(root, id, p.patch, { by: "human", who: opts.who, via: opts.via, why: `accepted ${pid} (proposed by ${p.by}): ${p.why}`, fromProposal: pid, now: opts.now });
    if (r.error) return { error: r.error };
  }
  const fresh = loadConstraints(root);
  const cur = fresh.find((x) => x.id === id)!;
  cur.proposals = (cur.proposals ?? []).filter((x) => x.id !== pid);
  if (!cur.proposals.length) delete cur.proposals;
  // A rejection is a person's decision too: it is recorded, so the history
  // says who turned the change down and why it was offered.
  if (!accept) {
    const at = (opts.now?.() ?? new Date()).toISOString();
    cur.changes = [...(cur.changes ?? []), { at, by: opts.via === "autonomous" ? "agent" as const : "human" as const, ...(opts.who ? { who: opts.who } : {}), ...(opts.via ? { via: opts.via } : {}), field: "proposal", before: p.patch, after: null, why: `rejected ${pid} (proposed by ${p.by}): ${p.why}`, fromProposal: pid }].slice(-CHANGES_KEPT);
  }
  saveConstraints(root, fresh);
  return { constraint: cur };
}

/** A person ratifies an agent- or orchestrator-stated rule: it becomes
 *  human-stated, and the history says who reviewed it. */
export function ratifyConstraint(root: string, id: string, opts: { who?: string; via?: DecisionDoor; now?: () => Date } = {}):
  { constraint?: Constraint; was?: string; error?: string } {
  const list = loadConstraints(root);
  const c = list.find((x) => x.id === id);
  if (!c) return { error: `no constraint ${id}` };
  if (c.source === "human") return { error: `${id} is already human-stated` };
  const was = c.source;
  const at = (opts.now?.() ?? new Date()).toISOString();
  // 2026-11-11: the agent's ratification in autonomous mode (autonomy.ts) is
  // stamped, never made a person's: `source` stays as it was
  if (opts.via === "autonomous") {
    if (c.ratified) return { error: `${id} is already ratified by the agent (${c.ratified.at})` };
    c.ratified = { by: "agent", via: "autonomous", at };
    c.changes = [...(c.changes ?? []), { at, by: "agent" as const, via: "autonomous" as const, field: "ratified", before: null, after: "agent", why: "ratified by the agent in autonomous mode" }].slice(-CHANGES_KEPT);
    saveConstraints(root, list);
    return { constraint: c, was };
  }
  c.source = "human";
  delete c.ratified;
  c.changes = [...(c.changes ?? []), { at, by: "human" as const, ...(opts.who ? { who: opts.who } : {}), ...(opts.via ? { via: opts.via } : {}), field: "source", before: was, after: "human", why: "ratified" }].slice(-CHANGES_KEPT);
  saveConstraints(root, list);
  return { constraint: c, was };
}

/** `autonomous off`: every agent ratification is taken back, so those rules
 *  wait for a person again (and are advice until one ratifies them). */
export function withdrawAgentRatifications(root: string, now: Date = new Date()): string[] {
  const list = loadConstraints(root);
  const ids: string[] = [];
  const at = now.toISOString();
  for (const c of list) {
    if (!c.ratified) continue;
    delete c.ratified;
    c.changes = [...(c.changes ?? []), { at, by: "human" as const, field: "ratified", before: "agent", after: null, why: "autonomous mode turned off: the agent's ratification withdrawn" }].slice(-CHANGES_KEPT);
    ids.push(c.id);
  }
  if (ids.length) saveConstraints(root, list);
  return ids;
}
