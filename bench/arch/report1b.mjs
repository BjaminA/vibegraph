// The deterministic 1B report: the logical axis only, every method through the
// 1A scorer, the sets kept apart. No clock, no absolute path and no revision.

import { KINDS, checkUnits } from "./answers.mjs";
import { analysisOf, derive, eligibleUnits, parseProject, withCopy } from "./pipeline.mjs";
import { CHOICE_RULE, METHODS_1B, SUCCESS_BAR, candidateViews, chooseMethod, factsFor, meetsBar } from "./methods1b.mjs";
import { SEEDS, scoreMethod } from "./report.mjs";
import { rate, tally } from "./score.mjs";
import { shuffleRuns, stabilityOf } from "./stability.mjs";
import { CANDIDATE_LIMITS, CANDIDATE_PARAMETERS, PARAMETER_REASONS } from "../../src/server/arch_candidates_types.ts";
import { LEIDEN_PARAMETERS, LEIDEN_REASONS } from "./leiden.mjs";

/** What each parameter is moved over. The two bounds on work and output are
 *  moved too, to show that they decide nothing here. */
export const SWEEPS = {
  simple: { majority: [0.3, 0.4, 0.5, 0.6, 0.7], separateParts: [2, 3, 4, 5], neighbours: [1, 2, 3], walkUnits: [50, 500], listedBoundaries: [50, 5000] },
  leiden: { resolution: [0.5, 0.75, 1, 1.25, 1.5, 2], seed: [1, 2, 3, 4, 5], randomness: [0.001, 0.01, 0.1] },
};

const isLogical = (k) => k.pairs.some((p) => p.axis === "logical");

/** How big the biggest group is, over every unit the method placed anywhere. */
function shapeOf(assignments) {
  const size = new Map();
  let placed = 0;
  for (const kind of KINDS) for (const gs of Object.values(assignments[kind])) { if (!gs.length) continue; placed++; for (const g of gs) size.set(g, (size.get(g) ?? 0) + 1); }
  return { groupCount: size.size, largestGroup: rate(Math.max(0, ...size.values()), placed) };
}

function scoreCase(kase, analysis, methods = METHODS_1B) {
  return Object.fromEntries(methods.map((m) => {
    const s = scoreMethod(m, kase, analysis);
    return [m.id, { ...shapeOf(s.assignments), ...(s.groups ? { groups: s.groups } : {}), coverage: s.coverage, assignments: s.assignments, logical: s.axes.logical }];
  }));
}

function summaryOf(view) {
  const n = (type) => view.edges.filter((e) => e.type === type).length;
  return {
    components: view.components.length, shared: view.shared.map((s) => s.symbols[0]), wiring: view.wiring.flatMap((w) => w.files),
    cycles: view.cycles.map((c) => c.members), unassigned: view.unassigned, notCovered: view.notCovered,
    subsystems: view.subsystems?.length ?? 0, boundaries: view.boundaries.length, overlappingWorkflows: view.overlaps.filter((o) => o.reaches.length).length,
    edges: Object.fromEntries(["call", "import", "shared-write", "read", "launch", "crossing"].map((t) => [t, n(t)])),
  };
}

function buildCase(kase, { sweep }) {
  return withCopy(kase.root, (root) => {
    const parsed = parseProject(root), eligible = eligibleUnits(parsed, root);
    checkUnits(kase, eligible);
    const derived = derive(parsed.envelope, root);
    const analysis = analysisOf(parsed.envelope, derived, eligible);
    const facts = factsFor(parsed, derived, root);
    analysis.views = candidateViews(facts);
    const runs = shuffleRuns(parsed, root, analysis.views, SEEDS);
    const record = {
      id: kase.id, set: kase.set, status: kase.status, root: kase.root,
      eligible: { entryPoints: eligible.entryPoints.length, modules: eligible.modules.length, notParsed: eligible.modules.filter((m) => !m.parsed).map((m) => m.id) },
      methods: scoreCase(kase, analysis),
      views: { simple: summaryOf(analysis.views.simple), leiden: summaryOf(analysis.views.leiden) },
      stability: { shuffles: runs, ...stabilityOf((fn) => withCopy(kase.root, fn), analysis.views, Object.keys(parsed.envelope.files)) },
    };
    // the same facts with one parameter moved
    const swept = !sweep ? null : Object.fromEntries(Object.entries(SWEEPS).map(([id, params]) => [id, Object.fromEntries(Object.entries(params).map(([name, values]) => [name, values.map((v) => {
      const views = candidateViews(facts, id === "simple" ? { parameters: { [name]: v } } : { leiden: { [name]: v } });
      return { value: v, score: scoreCase(kase, { ...analysis, views }, METHODS_1B.filter((m) => m.id === id))[id] };
    })]))]));
    return { kase, record, swept };
  });
}

const counts = ({ outcomes, ...rest }) => rest;
const sum = (rates) => rate(rates.reduce((n, r) => n + r.numerator, 0), rates.reduce((n, r) => n + r.denominator, 0));

/** Several cases as one: pair outcomes added first, then the rate. */
export function poolScores(scores) {
  const of = (kinds) => ({
    ...counts(tally(scores.flatMap((s) => kinds.flatMap((k) => s.logical[k].outcomes)))),
    coverage: sum(scores.flatMap((s) => kinds.map((k) => s.coverage[k]))),
    unsupported: scores.reduce((n, s) => n + kinds.reduce((x, k) => x + s.logical[k].unsupported.length, 0), 0),
  });
  return { ...Object.fromEntries(KINDS.map((k) => [k, of([k])])), both: of(KINDS) };
}

/** Pairs a method got wrong, by id, with what it did. */
export const wrongPairs = (scores) => scores.flatMap((s) => KINDS.flatMap((k) => s.logical[k].outcomes))
  .filter((o) => (o.label === "must-link" && o.placed !== "together") || (o.label === "must-separate" && o.placed !== "apart"))
  .map((o) => ({ id: o.id, label: o.label, placed: o.placed }));

function setOf(built, ids) {
  const list = built.filter((b) => ids.includes(b.kase.id));
  if (!list.length) return null;
  return {
    cases: list.map((b) => b.kase.id),
    methods: Object.fromEntries(METHODS_1B.map((m) => {
      const scores = list.map((b) => b.record.methods[m.id]);
      return [m.id, { ...poolScores(scores), wrong: wrongPairs(scores), unsupported: scores.flatMap((s) => KINDS.flatMap((k) => s.logical[k].unsupported)) }];
    })),
  };
}

function sweepTable(built) {
  const small = (s) => ({ precision: s.precision, recall: s.recall, right: s.correctLinks + s.correctSeparations, pairs: s.mustLink + s.mustSeparate });
  return Object.fromEntries(Object.entries(SWEEPS).map(([id, params]) => [id, Object.fromEntries(Object.entries(params).map(([name, values]) => [name, values.map((value, i) => {
    const at = (b) => b.swept[id][name][i].score;
    return { value, both: small(poolScores(built.map(at)).both), largestGroup: Math.max(...built.map((b) => at(b).largestGroup.value ?? 0)) };
  })]))]));
}

/** `core` and `dev` are parsed answer keys; `heldOut` is null until it is opened. */
export function buildReport1b({ core, dev, heldOut = null, cost = null }) {
  const variants = core.filter((c) => c.set === "held-out" && isLogical(c)), headline = core.filter((c) => c.set === "headline" && isLogical(c));
  const pending = core.filter((c) => c.set === "pending" && isLogical(c));
  const developed = [...headline, ...dev];
  const built = [
    ...developed.map((k) => buildCase(k, { sweep: true })),
    ...variants.map((k) => buildCase(k, { sweep: false })),
    ...pending.map((k) => buildCase(k, { sweep: false })),
    ...(heldOut ?? []).map((k) => buildCase(k, { sweep: false })),
  ];
  const ids = (list) => list.map((c) => c.id);
  const opened = heldOut ? setOf(built, ids(heldOut)) : null;
  const choice = chooseMethod({ heldOut: opened && { simple: opened.methods.simple.both, leiden: opened.methods.leiden.both }, cost });
  return {
    format: "vibegraph.arch-bench", version: 1, milestone: "1B", axis: "logical",
    methods: METHODS_1B.map(({ id, title, source, claims }) => ({ id, title, ...(source ? { source } : {}), claim: claims.logical })),
    parameters: {
      simple: Object.entries(CANDIDATE_PARAMETERS).map(([name, value]) => ({ name, value, reason: PARAMETER_REASONS[name] })),
      leiden: Object.entries(LEIDEN_PARAMETERS).map(([name, value]) => ({ name, value, reason: LEIDEN_REASONS[name] })),
    },
    choice: { rule: CHOICE_RULE, bar: SUCCESS_BAR, ...choice, ...(choice.decided ? { heldOut: meetsBar(opened.methods[choice.chosen].both, opened.methods.clusters.both) } : {}) },
    sets: {
      core: setOf(built, ids(headline)), coreRenamed: setOf(built, ids(variants)), development: setOf(built, ids(dev)),
      heldOut: opened ?? { status: "not opened" }, pending: setOf(built, ids(pending)),
    },
    sensitivity: { cases: ids(developed), methods: sweepTable(built.filter((b) => b.swept)) },
    limits: CANDIDATE_LIMITS,
    cases: built.map((b) => b.record),
  };
}
