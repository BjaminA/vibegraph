// What a hooked run changed in the plan (2026-10-26, from field use), zero
// tokens, read at the gate:
//   - the roadmap stages it unblocks, when the run builds a stage;
//   - a planned rule whose files the run wrote into and whose check cannot be
//     read against what it built (the check targets something the new code does
//     not use), with checks that would read and pass (check_candidates.ts);
//   - a stated rule whose check read before the run and does not now: the same
//     drift, the same candidates.
// A person adopts a candidate; nothing here changes a rule.

import type { BuildPlan } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import type { RunImpact } from "../shared/run_summary_wire.ts";
import { checkConstraint, isConstraintCheck, type CheckFacts } from "./constraint_grammar.ts";
import { candidateChecks } from "./check_candidates.ts";
import { pathAllowed } from "../shared/path_match.ts";

export interface ImpactRow { id: string; described: string; verdict: string; reason: string }
export interface ImpactInput {
  changedFiles: string[];
  stage?: string;
  roadmap: Pick<BuildPlan, "items"> | null;
  plan: Plan | null;
  facts: CheckFacts;
  /** the stated checks before the run and after it */
  before: ImpactRow[];
  after: ImpactRow[];
  /** the stated rules, for each one's files */
  constraints: Array<{ id: string; check?: unknown; checks?: unknown[] }>;
  thirdParty?: (tool: string) => boolean;
}

/** The files a check is about: its own `files`, and a planned rule's. */
function scopeOf(check: unknown, extra: readonly string[] = []): string[] {
  const files = (check as { files?: unknown } | null)?.files;
  return [...new Set([...(Array.isArray(files) ? files.filter((f): f is string => typeof f === "string") : []), ...extra])];
}

export function runImpact(i: ImpactInput): RunImpact[] {
  const out: RunImpact[] = [];
  const opts = { thirdParty: i.thirdParty };
  if (i.stage && i.roadmap) {
    const next = i.roadmap.items.filter((it) => it.needs.includes(i.stage!) && it.status !== "built").map((it) => it.id);
    if (next.length) out.push({ kind: "unblocks", stages: next, text: `once stage ${i.stage} is marked built, ${next.join(", ")} can build` });
  }
  for (const p of i.plan?.policies ?? []) {
    if (p.status === "dropped" || !p.check || !isConstraintCheck(p.check)) continue;
    const scope = scopeOf(p.check, p.files ?? []);
    if (!scope.length || !i.changedFiles.some((f) => pathAllowed(f, scope))) continue;
    const r = checkConstraint(i.facts, p.check);
    if (r.verdict !== "unverifiable") continue;
    out.push({ kind: "rule-uncheckable", rule: `plan:${p.id}`, text: `planned rule ${p.id} can't be checked against what this run built: ${r.reason}`, candidates: candidateChecks(i.facts, scope, opts) });
  }
  const was = new Map(i.before.map((r) => [`${r.id}|${r.described}`, r.verdict]));
  for (const r of i.after) {
    if (r.verdict !== "unverifiable" || was.get(`${r.id}|${r.described}`) !== "pass") continue;
    const c = i.constraints.find((x) => x.id === r.id);
    // one check to replace, or none offered: a rule of several clauses is edited by hand
    const scope = c?.check && !c.checks?.length ? scopeOf(c.check) : [];
    out.push({ kind: "rule-uncheckable", rule: r.id, text: `${r.id}'s check read before this run and cannot be checked now: ${r.reason}`, ...(scope.length ? { candidates: candidateChecks(i.facts, scope, opts) } : {}) });
  }
  return out;
}
