// The methods 1B compares, all read on the logical axis, and the rule that
// chooses between the two new ones. A method here has the shape methods.mjs
// describes, so the 1A scorer reads it unchanged.

import { buildCandidates } from "../../src/server/arch_candidates.ts";
import { candidateFacts } from "../../src/server/arch_candidates_input.ts";
import { leidenPartition } from "./leiden.mjs";
import { CLUSTERS, CONTROLS } from "./methods.mjs";

/** Both new methods over one set of facts. */
export function candidateViews(facts, { parameters, leiden } = {}) {
  return {
    simple: buildCandidates(facts, { parameters }).view,
    leiden: buildCandidates(facts, { parameters, partition: leidenPartition(leiden) }).view,
  };
}
export const factsFor = (parsed, derived, root) => candidateFacts(root, parsed.envelope, { stack: derived.stack, crossings: derived.crossings, ledger: parsed.ledger });

const placed = (record, eligible) => new Map(eligible.map((u) => [u, record[u] ?? []]).filter(([, gs]) => gs.length));
const viewMethod = (id, title, source, claim) => ({
  id, title, source, claims: { logical: claim },
  groups: (a) => a.views[id].components.map((c) => ({ id: c.id, label: c.label, members: [...c.entryPoints, ...c.modules.map((m) => m.file)].sort() })),
  place: (a) => ({
    "entry-point": placed(a.views[id].placements.entryPoints, a.eligible.entryPoints),
    module: placed(a.views[id].placements.files, a.eligible.modules.map((m) => m.id)),
  }),
});

export const SIMPLE = viewMethod("simple", "Candidates, simple method", "partitionByEvidence, src/server/arch_candidates_partition.ts", "it proposes one responsibility per component");
export const LEIDEN = viewMethod("leiden", "Candidates, Leiden", "leidenPartition, bench/arch/leiden.mjs", "the same view, partitioned by a community method");
/** The boxes 1A measured, read as components. Nothing in the product claims this. */
export const BASELINE = { ...CLUSTERS, title: "Existing clusters, read as components", claims: { logical: "the 1A diagnostic: what the boxes would score if someone read them as components" } };
export const METHODS_1B = [BASELINE, SIMPLE, LEIDEN, ...CONTROLS];

// ── the choice, fixed before any held-out case was opened ────────────────

export const CHOICE_RULE = { morePairsRight: 2, buildTimeRatio: 2, peakMemoryRatio: 1.5 };
export const SUCCESS_BAR = { precisionAbove: 0.38 };

const right = (s) => s.correctLinks + s.correctSeparations;
const noLower = (a, b) => (b.value === null ? true : a.value !== null && a.value >= b.value);

/** Which of the two is kept. `heldOut` holds each method's pooled score over
 *  both unit kinds, or null while the set is closed; `cost` the medians on the
 *  larger project. Without either there is no decision. */
export function chooseMethod({ heldOut, cost }) {
  if (!heldOut) return { decided: false, chosen: null, reason: "not decided: held-out not opened" };
  if (!cost) return { decided: false, chosen: null, reason: "not decided: no cost was measured on the larger project" };
  const { simple, leiden } = heldOut;
  const tests = {
    morePairsRight: { need: CHOICE_RULE.morePairsRight, got: right(leiden) - right(simple), holds: right(leiden) - right(simple) >= CHOICE_RULE.morePairsRight },
    precisionNoLower: { simple: simple.precision, leiden: leiden.precision, holds: noLower(leiden.precision, simple.precision) },
    recallNoLower: { simple: simple.recall, leiden: leiden.recall, holds: noLower(leiden.recall, simple.recall) },
    buildTime: { limit: CHOICE_RULE.buildTimeRatio, holds: cost.leiden.medianMs <= cost.simple.medianMs * CHOICE_RULE.buildTimeRatio },
    peakMemory: { limit: CHOICE_RULE.peakMemoryRatio, holds: cost.leiden.peakMb <= cost.simple.peakMb * CHOICE_RULE.peakMemoryRatio },
  };
  const failed = Object.entries(tests).filter(([, t]) => !t.holds).map(([k]) => k);
  return { decided: true, chosen: failed.length ? "simple" : "leiden", reason: failed.length ? `the simple method is kept: Leiden fails ${failed.join(", ")}` : "Leiden meets every condition", tests };
}

/** Did the chosen method clear the bar on the held-out cases? */
export function meetsBar(chosen, clusters) {
  const p = chosen.precision.value, base = clusters.precision.value;
  const precision = p !== null && p > SUCCESS_BAR.precisionAbove && (base === null || p > base);
  const recall = noLower(chosen.recall, clusters.recall);
  return { precision, recall, success: precision && recall };
}
