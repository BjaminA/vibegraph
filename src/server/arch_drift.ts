// Has the map moved since its groups were ratified? (2026-10-05)
//
// Ratifying the groups is a person's decision about the map as it was. Rules
// (src/shared/arch_rules.ts) carry most growth into the right group with no
// model; what they cannot carry is a new KIND of thing: a cluster no rule
// matches, a new deployment unit, a new planned process, a group whose code
// is gone. This measures exactly those against the baseline stored at
// ratification, deterministically, on every re-derive:
//   substantial  a new deployment unit, a new planned process or module, a
//                box the agreed plan made (arch_plan_split.ts) in no group, a
//                group that now holds nothing, or new unplaced clusters past
//                one, or past a tenth of the map — the view asks for an
//                UPDATE pass (arch_propose.ts, mode "update");
//   minor        anything else that moved (a new entry point in an existing
//                box included) — counted, not asked about;
//   none.
// Zero tokens. The update itself is the person's choice.

import type { ArchDrift, ArchModelRecord } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import type { InfraFact } from "./infra_manifests.ts";
import type { ArchBaseline, ArchStore } from "./arch_store.ts";
import { ratifiedAt } from "./arch_store.ts";
import { staleLabels, type LabelFacts } from "./arch_label_drift.ts";
import { resolveMembers } from "../shared/arch_rules.ts";
import { whoDecidesText } from "./autonomy.ts";

const DEPLOY_KINDS = new Set(["service", "pm2-app", "process", "k8s", "resource"]);

/** The deployment units the manifests declare, as stable keys. */
export function deployUnits(facts: readonly InfraFact[]): string[] {
  const out = new Set<string>();
  for (const f of facts) {
    if (DEPLOY_KINDS.has(f.kind)) out.add(`${f.kind}:${f.name}`);
    else if (f.kind === "base-image") out.add(`dockerfile:${f.file}`);
  }
  return [...out].sort();
}

const clustersOf = (m: Pick<ArchModelRecord, "nodes">) => m.nodes.filter((n) => n.kind === "cluster");
const unplacedPlanBoxes = (clusters: ArchModelRecord["nodes"], wasUngrouped: Set<string>) =>
  clusters.filter((n) => n.id.startsWith("cluster:plan:") && !n.group && !wasUngrouped.has(n.id)).map((n) => n.id);
const plannedOf = (plan: Plan | null): string[] => !plan ? [] : [
  ...plan.processes.filter((p) => p.status !== "dropped").map((p) => `processes:${p.id}`),
  ...(plan.modules ?? []).filter((m) => m.status !== "dropped").map((m) => `modules:${m.id}`),
].sort();

/** What the map holds now — stored at ratification. `applied` is the map
 *  with the just-ratified groups on it (who is grouped is part of it). */
export function archBaseline(applied: Pick<ArchModelRecord, "nodes">, facts: readonly InfraFact[], plan: Plan | null, now = new Date()): ArchBaseline {
  const clusters = clustersOf(applied);
  return {
    at: now.toISOString(),
    clusters: clusters.map((n) => n.id).sort(),
    ungrouped: clusters.filter((n) => !n.group).map((n) => n.id).sort(),
    deploy: deployUnits(facts),
    entryPoints: [...new Set(clusters.flatMap((n) => n.entryPoints ?? []))].sort(),
    boxEntries: Object.fromEntries(clusters.map((n) => [n.id, [...(n.entryPoints ?? [])].sort()])),
    ...(plan ? { planRevision: plan.revision, planned: plannedOf(plan) } : {}),
  };
}

/** The drift since ratification, or null when nothing is ratified. A store
 *  ratified before baselines existed is measured from an empty baseline of
 *  deployment units and plan items it cannot know: it says so. */
export function archDrift(applied: ArchModelRecord, store: ArchStore, facts: readonly InfraFact[], plan: Plan | null, labelFacts: LabelFacts | null = null, auto = false): ArchDrift | null {
  const r = ratifiedAt(store);
  if (!r) return null;
  const b = store.baseline;
  const clusters = clustersOf(applied);
  const now = new Set(clusters.map((n) => n.id));
  const was = new Set(b?.clusters ?? clusters.map((n) => n.id));
  const wasUngrouped = new Set(b?.ungrouped ?? []);
  const unplaced = clusters.filter((n) => !n.group && !wasUngrouped.has(n.id)).map((n) => n.id);
  const added = [...now].filter((id) => !was.has(id));
  const removed = [...was].filter((id) => !now.has(id));
  const deployAdded = b ? deployUnits(facts).filter((d) => !b.deploy.includes(d)) : [];
  // 2026-10-12 (field review: four new entry points landed in existing boxes
  // and drift said none) — a new entry point is drift; and a box the agreed
  // plan made that no group holds is a person's statement the groups miss
  const entriesAdded = b?.entryPoints ? [...new Set(clusters.flatMap((n) => n.entryPoints ?? []))].filter((e) => !b.entryPoints!.includes(e)).sort() : [];
  const planBoxes = unplacedPlanBoxes(clusters, wasUngrouped);
  // a ratified NAME on a box whose members changed since: the name may no
  // longer say what is inside (field review: "Partner exchange and
  // provisioning scripts" left holding one smoke test)
  const staleNames = Object.entries(store.names ?? {}).flatMap(([box, name]) => {
    const was = b?.boxEntries?.[box], now = clusters.find((n) => n.id === box)?.entryPoints;
    if (!was || !now) return [];
    const nowS = [...now].sort();
    return was.some((e) => !nowS.includes(e)) ? [{ box, name, was, now: nowS }] : [];
  });
  const plannedAdded = b?.planned ? plannedOf(plan).filter((p) => !b.planned!.includes(p)) : [];
  // 2026-10-29 (a field review read "11 groups hold nothing now" while a
  // pending regroup only hid them): what a stated group holds is resolved from
  // the stated groups on their own, whatever the map draws; a group the
  // pending proposal replaces is HIDDEN by it, said apart from empty.
  const drawn = new Set(applied.groups.filter((g) => g.source === "stated").map((g) => g.id));
  const members = resolveMembers(store.groups, applied);
  const nodeIds = new Set(applied.nodes.map((n) => n.id));
  const holds = (id: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    return (members.get(id)?.members ?? []).some((m) => nodeIds.has(m) || (members.has(m) && holds(m, seen)));
  };
  const emptied = store.groups.filter((g) => !g.planned && !holds(g.id)).map((g) => g.id);
  const hidden = store.proposal ? store.groups.filter((g) => !drawn.has(g.id) && !emptied.includes(g.id)).map((g) => g.id) : [];
  // held by box id alone: a box renamed by an upgrade leaves such a group (a split box stays)
  const idOnly = store.groups.filter((g) => !g.match?.length && !g.planned && g.wraps.some((w) => !store.groups.some((x) => x.id === w))).map((g) => g.id);
  // a stated start-here entry the code no longer has (the path is a person's statement)
  const entries = new Set(clusters.flatMap((n) => n.entryPoints ?? []));
  const pathGone = (store.primaryPath ?? []).filter((e) => !entries.has(e));
  const reasons: string[] = [];
  if (deployAdded.length) reasons.push(`${deployAdded.length} new deployment unit${deployAdded.length === 1 ? "" : "s"}: ${deployAdded.slice(0, 4).join(", ")}`);
  if (plannedAdded.length) reasons.push(`${plannedAdded.length} new planned item${plannedAdded.length === 1 ? "" : "s"}: ${plannedAdded.slice(0, 4).join(", ")}`);
  if (planBoxes.length) reasons.push(`${planBoxes.length} box${planBoxes.length === 1 ? "" : "es"} the agreed plan names, in no group: ${planBoxes.slice(0, 4).join(", ")}`);
  for (const s of staleNames) reasons.push(`the name "${s.name}" was given to ${s.box} when it held ${s.was.length} entry point${s.was.length === 1 ? "" : "s"}; it now holds ${s.now.length ? s.now.map((e) => e.split(":")[0].split("/").pop()).join(", ") : "none"} — rename it, or update the groups`);
  if (entriesAdded.length) reasons.push(`${entriesAdded.length} new entry point${entriesAdded.length === 1 ? "" : "s"}: ${entriesAdded.slice(0, 4).join(", ")}`);
  if (emptied.length) reasons.push(`${emptied.length} group${emptied.length === 1 ? " holds" : "s hold"} nothing now: ${emptied.slice(0, 4).join(", ")}`);
  if (pathGone.length) reasons.push(`the stated primary path names ${pathGone.slice(0, 3).join(", ")}, which ${pathGone.length === 1 ? "is" : "are"} no longer an entry point: re-state the path (a person's step)`);
  const pendingMode = store.proposal?.mode ? `${store.proposal.mode} ` : "";
  if (hidden.length) reasons.push(`${hidden.length} stated group${hidden.length === 1 ? " is" : "s are"} hidden by the pending ${pendingMode}proposal, not emptied: ${hidden.slice(0, 4).join(", ")}${hidden.length > 4 ? ", …" : ""} (decide the proposal, ${whoDecidesText(auto, "a person's step", "yours in autonomous mode")}, then read drift again)`);
  const manyUnplaced = unplaced.length >= 2 || (clusters.length > 0 && unplaced.length / clusters.length > 0.1);
  if (unplaced.length) reasons.push(`${unplaced.length} cluster${unplaced.length === 1 ? "" : "s"} in no group: ${unplaced.slice(0, 4).join(", ")}`);
  const placedInGroup = added.filter((id) => !unplaced.includes(id));
  // a box split from a grouped box went with it, not by a rule (arch_rules.ts)
  const split = placedInGroup.filter((id) => clusters.find((n) => n.id === id)?.splitFrom);
  const placedByRule = placedInGroup.filter((id) => !split.includes(id));
  if (placedByRule.length) reasons.push(`${placedByRule.length} new cluster${placedByRule.length === 1 ? "" : "s"} placed by the groups' rules: ${placedByRule.slice(0, 4).join(", ")}`);
  if (split.length) reasons.push(`${split.length} new box${split.length === 1 ? "" : "es"} split from a grouped box, in that box's group: ${split.slice(0, 4).join(", ")}`);
  if (removed.length) reasons.push(`${removed.length} cluster${removed.length === 1 ? "" : "s"} gone`);
  if (!b) reasons.push("ratified before baselines were kept: deployment units and plan items are measured from now on");
  // 2026-10-07 — a ratified LABEL the facts no longer support (arch_label_drift.ts):
  // membership can stand still while the words go stale
  const labels = staleLabels(applied, store, labelFacts);
  for (const l of labels) reasons.push(`the label "${l.label}" ${l.why}`);
  const substantial = deployAdded.length > 0 || plannedAdded.length > 0 || emptied.length > 0 || (unplaced.length > 0 && manyUnplaced) || labels.length > 0 || planBoxes.length > 0 || staleNames.length > 0 || pathGone.length > 0;
  const moved = substantial || unplaced.length > 0 || added.length > 0 || removed.length > 0 || entriesAdded.length > 0;
  return {
    level: substantial ? "substantial" : moved ? "minor" : "none",
    unplaced, added, removed, deployAdded, plannedAdded, emptied,
    ...(hidden.length ? { hidden } : {}),
    ...(idOnly.length ? { idOnly } : {}),
    ...(pathGone.length ? { pathGone } : {}),
    ...(entriesAdded.length ? { entriesAdded } : {}),
    ...(staleNames.length ? { staleNames } : {}),
    ...(labels.length ? { labels } : {}),
    reasons: moved || hidden.length ? reasons : [],
    since: b?.at ?? r.at,
  };
}
