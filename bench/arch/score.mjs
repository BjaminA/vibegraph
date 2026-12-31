// The scorer. Pure: labelled pairs and one method's placements in, counts and
// rates out. It never sees how a method grouped anything.
//
// A placement is a Map from unit id to the ids of the groups that hold it.
// Two units are TOGETHER when they share a group, APART when both are placed
// and share none, and the method ABSTAINS when either is in no group.

/** A rate with its counts. An empty denominator has no value: null, never 0 or 1. */
export const rate = (numerator, denominator) => ({ numerator, denominator, value: denominator ? Number((numerator / denominator).toFixed(4)) : null });

export function relationOf(assign, a, b) {
  const ga = assign.get(a) ?? [], gb = assign.get(b) ?? [];
  if (!ga.length || !gb.length) return "abstained";
  return ga.some((g) => gb.includes(g)) ? "together" : "apart";
}

/** One axis, one unit kind: what became of every labelled pair. */
export function scorePairs(pairs, assign) {
  const outcomes = [...pairs].sort((x, y) => (x.id < y.id ? -1 : 1)).map((p) => ({ id: p.id, label: p.label, placed: relationOf(assign, p.a, p.b) }));
  return tally(outcomes);
}

/** Counts and rates from pair outcomes, so cases add up before a rate is taken. */
export function tally(outcomes) {
  const n = (label, placed) => outcomes.filter((o) => o.label === label && (!placed || o.placed === placed)).length;
  const correctLinks = n("must-link", "together"), falseLinks = n("must-separate", "together");
  return {
    mustLink: n("must-link"), mustSeparate: n("must-separate"), ambiguous: n("ambiguous"),
    correctLinks, falseLinks,
    missedLinks: n("must-link", "apart"),
    correctSeparations: n("must-separate", "apart"),
    // counted on their own; one on a must-link pair is also a miss, because
    // recall divides by every must-link pair
    abstentions: { mustLink: n("must-link", "abstained"), mustSeparate: n("must-separate", "abstained") },
    precision: rate(correctLinks, correctLinks + falseLinks),
    recall: rate(correctLinks, n("must-link")),
    outcomes,
  };
}

/** Coverage over EVERY eligible unit, labelled or not. */
export function coverage(unitIds, assign) {
  const unassigned = unitIds.filter((u) => !(assign.get(u) ?? []).length).sort();
  return { ...rate(unitIds.length - unassigned.length, unitIds.length), unassigned };
}

/** A placement nothing supports: a unit with no single owner on this axis put
 *  in exactly one group, or a placed id that is not an eligible unit. */
export function unsupportedPlacements(unitIds, noSingleOwner, assign) {
  const eligible = new Set(unitIds);
  const out = [];
  for (const u of noSingleOwner) if ((assign.get(u) ?? []).length === 1) out.push({ id: u, why: "no single owner, placed in exactly one group" });
  for (const [u, gs] of assign) if (gs.length && !eligible.has(u)) out.push({ id: u, why: "not an eligible unit" });
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** The bar the two controls are read against. It tells a working scorer from a
 *  broken one; it is not a target for any grouping method. */
export const CONTROL_CRITERION = { precision: 0.9, recall: 0.9 };

export function verdicts(score, criterion = CONTROL_CRITERION) {
  const say = (r, bar) => (r.value === null ? "unavailable" : r.value >= bar ? "pass" : "fail");
  return { precision: say(score.precision, criterion.precision), recall: say(score.recall, criterion.recall) };
}
