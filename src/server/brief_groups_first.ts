// GROUPS FIRST (2026-10-09, from a field brief that described a remote,
// policy-gated command platform as "a local shell-out"). A brief's sentences
// say what a codebase is FOR; the groups — which boxes deploy together and
// which trust zone they share — are where that intention shows first. So a
// full draft asks for the groups ALONE when none is settled, and waits for a
// person to decide them; once they are settled (ratified, or written in
// architecture.json) the brief is drafted with them as citable statements and
// without a groups section of its own (a pending proposal then waits beside it).
// `--skip-groups` keeps the one-call draft.
//
// 2026-10-21 — the groups are PROPOSED by the architecture proposal
// (arch_propose.ts), the same call as the map's "Propose groups": the derived
// map, the deployment files, the docs, the plan, and rules a later box joins
// by. The Brief's own groups section had proposed them from a one-line
// instruction, with members and no rules; on a real project the setup's run
// (which took this path) grouped worse than the map's button. This step only
// decides WHEN groups come first; `--only groups` still revises them in a Brief.

import type { ArchModelRecord } from "../shared/protocol.ts";
import type { BriefRecord } from "../shared/brief_types.ts";
import { loadArchStore, ratifiedAt } from "./arch_store.ts";
import { sectionSummary } from "./brief_store.ts";
import { autonomousMode, whoDecidesText } from "./autonomy.ts";

export type GroupsStep =
  | { step: "groups"; why: string }
  | { step: "wait"; why: string }
  | { step: "brief"; skipGroups: boolean; note?: string };

/** What a draft does about groups. `only` / `stale` drafts are unchanged. */
export function groupsStep(root: string, rec: BriefRecord, model: ArchModelRecord, opts: { only?: string; stale?: boolean; skip?: boolean } = {}): GroupsStep {
  if (opts.only || opts.stale || opts.skip) return { step: "brief", skipGroups: false };
  const store = loadArchStore(root);
  const pendingBrief = !!(rec.proposed && sectionSummary(rec.proposed, "groups"));
  const settled = !!ratifiedAt(store) || (model.groups ?? []).some((g) => g.source === "stated");
  // 2026-10-12 (field review: a pending groups draft — "even a bad one" —
  // stopped every brief) — with groups already settled, the brief is drafted
  // through them and the pending proposal is left for its person, untouched
  if ((pendingBrief || store.proposal) && settled) {
    return { step: "brief", skipGroups: true, note: `${pendingBrief ? "the brief's proposed groups" : "a proposed architecture"} still wait${pendingBrief ? "" : "s"} for ${whoDecidesText(autonomousMode(root), "a person", "you (autonomous mode)")}; this draft reads the codebase through the groups already settled` };
  }
  if (pendingBrief || store.proposal) {
    return { step: "wait", why: `${pendingBrief ? "the brief's proposed groups wait" : "a proposed architecture waits"} for ${whoDecidesText(autonomousMode(root), "a person", "you (autonomous mode: it is yours)")} — ratify or reject ${pendingBrief ? "them (`brief codebase ratify|reject groups`, the card or the inbox)" : "it on the map (or `architecture --ratify|--reject`)"}, then draft the brief; or draft now with --skip-groups` };
  }
  if (settled) return { step: "brief", skipGroups: true };
  return { step: "groups", why: "no groups are settled yet: the groups are proposed first (which boxes deploy together, which trust zone they share), because the brief reads the codebase through them — decide them, then draft the brief" };
}

/** 2026-10-23: the step the card's button showed ("groups" for "Propose groups
 *  first", "brief" for a draft), against the step this press would take. A card
 *  drawn from older state (another project's, another tab's, the CLI's) said
 *  "Draft it" and the press proposed groups. A caller that names no step (the
 *  setup run, the CLI) is not checked. */
export function stepMoved(expect: unknown, gs: GroupsStep): string | null {
  if (expect === "groups" && gs.step !== "groups") return `the Brief's state moved since the card was drawn: ${gs.step === "wait" ? gs.why : "the groups are settled, so the next step is the brief itself"}`;
  if (expect === "brief" && gs.step === "groups") return "the Brief's state moved since the card was drawn: no groups are settled for this project, so the groups are proposed first";
  return null;
}
