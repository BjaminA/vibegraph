// The deterministic report: every case built, scored and shuffled. No clock, no
// absolute path and no revision in it, so a fresh checkout gives the same bytes.

import { AXES, KINDS, checkUnits } from "./answers.mjs";
import { CONTROLS, METHODS } from "./methods.mjs";
import { analysisOf, derive, eligibleUnits, parseProject, shuffleEnvelope, withCopy } from "./pipeline.mjs";
import { CONTROL_CRITERION, coverage, scorePairs, tally, unsupportedPlacements, verdicts } from "./score.mjs";
import { traceCase } from "./trace.mjs";

export const SEEDS = [1, 2, 3, 4, 5];
const TRACED = new Set(["reporting_app", "processes_demo"]);
/** The pair the milestone asks for: one process, two responsibilities. */
export const EXAMPLE = { case: "reporting_app", runtime: "ra-r01", logical: "ra-l04" };

const plain = (assign) => Object.fromEntries([...assign].map(([u, gs]) => [u, [...gs].sort()]).sort(([a], [b]) => (a < b ? -1 : 1)));

/** One method on one case. */
export function scoreMethod(method, kase, analysis) {
  const ids = { "entry-point": analysis.eligible.entryPoints, module: analysis.eligible.modules.map((m) => m.id) };
  const pairsOn = (axis, kind) => kase.pairs.filter((p) => p.axis === axis && p.kind === kind);
  const measure = (axis, kind, assign) => ({
    coverage: coverage(ids[kind], assign),
    ...scorePairs(pairsOn(axis, kind), assign),
    unsupported: unsupportedPlacements(ids[kind], kase.noSingleOwner.filter((u) => u.axis === axis && u.kind === kind).map((u) => u.id), assign),
  });
  const overall = method.place(analysis);
  const axes = {};
  for (const axis of AXES) {
    const claimed = Object.hasOwn(method.claims, axis);
    const place = claimed ? method.place(analysis, axis) : null;
    axes[axis] = Object.fromEntries(KINDS.map((kind) => [kind, claimed
      ? { claimed, ...measure(axis, kind, place[kind]) }
      : { claimed, unresolved: pairsOn(axis, kind).map((p) => p.id).sort() }]));
  }
  const groups = method.groups ? method.groups(analysis).sort((a, b) => (a.id < b.id ? -1 : 1)) : null;
  return {
    ...(groups ? { groupCount: groups.length, groups } : {}),
    coverage: Object.fromEntries(KINDS.map((kind) => [kind, coverage(ids[kind], overall[kind])])),
    assignments: Object.fromEntries(KINDS.map((kind) => [kind, plain(overall[kind])])),
    axes,
    ...(Object.hasOwn(method.claims, "logical") ? {} : { diagnostic: { logical: Object.fromEntries(KINDS.map((kind) => [kind, measure("logical", kind, method.place(analysis, "logical")[kind])])) } }),
  };
}

/** What must not move when the inputs are given in another order: every
 *  assignment and group, and the model's own boxes and lines. Sorted, nothing
 *  dropped. */
export function normalForm(analysis, model) {
  const out = {};
  for (const m of METHODS) {
    const placed = m.place(analysis);
    for (const kind of KINDS) for (const [u, gs] of Object.entries(plain(placed[kind]))) out[`${m.id} ${kind} ${u}`] = gs.join(", ");
    for (const g of m.groups(analysis)) out[`${m.id} group ${g.id}`] = g.members.join(", ");
  }
  for (const n of model.nodes) out[`box ${n.id}`] = n.label;
  for (const e of model.edges) out[`line ${e.id}`] = String(e.count);
  return out;
}

export function differences(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort()
    .map((k) => ({ id: k, unshuffled: a[k] ?? null, shuffled: b[k] ?? null }));
}

function buildCase(kase) {
  return withCopy(kase.root, (root) => {
    const parsed = parseProject(root);
    const eligible = eligibleUnits(parsed, root);
    checkUnits(kase, eligible);
    const env = parsed.envelope;
    const derived = derive(env, root);
    const analysis = analysisOf(env, derived, eligible);
    const base = normalForm(analysis, derived.model);
    const runs = SEEDS.map((seed) => {
      const env2 = shuffleEnvelope(env, seed);
      const d2 = derive(env2, root);
      const diff = differences(base, normalForm(analysisOf(env2, d2, eligible), d2.model));
      return { seed, identical: !diff.length, differences: diff };
    });
    const record = {
      id: kase.id, set: kase.set, status: kase.status, root: kase.root,
      ...(kase.labelsOf ? { labelsOf: kase.labelsOf } : {}),
      eligible: {
        entryPoints: eligible.entryPoints.length, modules: eligible.modules.length, testEntryPointsLeftOut: eligible.tests.length,
        notParsed: eligible.modules.filter((m) => !m.parsed).map((m) => ({ id: m.id, reason: m.reason })),
      },
      incomplete: derived.model.incomplete ?? [],
      regroupRefused: analysis.refusedRegroup,
      methods: Object.fromEntries(METHODS.map((m) => [m.id, scoreMethod(m, kase, analysis)])),
      shuffles: { identical: runs.every((r) => r.identical), runs },
      ...(TRACED.has(kase.id) ? { trace: traceCase(env, derived, eligible, analysis) } : {}),
    };
    const controls = Object.fromEntries(CONTROLS.map((m) => [m.id, scoreMethod(m, kase, analysis)]));
    return { kase, record, controls };
  });
}

const counts = ({ outcomes, ...rest }) => rest;

/** Cases added up: pair outcomes first, then the rate, so a small case weighs
 *  what its pairs weigh. */
function pool(method, scored) {
  const at = (axis, kind, section) => scored.map((s) => section(s, axis, kind));
  const add = (parts) => ({
    ...counts(tally(parts.flatMap((p) => p.outcomes))),
    coverage: sumRates(parts.map((p) => p.coverage)),
    unsupported: parts.reduce((n, p) => n + p.unsupported.length, 0),
  });
  const axes = Object.fromEntries(AXES.map((axis) => [axis, Object.fromEntries(KINDS.map((kind) => {
    const parts = at(axis, kind, (s, a, k) => s.axes[a][k]);
    return [kind, Object.hasOwn(method.claims, axis) ? { claimed: true, ...add(parts) } : { claimed: false, unresolved: parts.reduce((n, p) => n + p.unresolved.length, 0) }];
  }))]));
  return {
    coverage: Object.fromEntries(KINDS.map((k) => [k, sumRates(scored.map((s) => s.coverage[k]))])),
    axes,
    ...(Object.hasOwn(method.claims, "logical") ? {} : { diagnostic: { logical: Object.fromEntries(KINDS.map((k) => [k, add(at("logical", k, (s) => s.diagnostic.logical[k]))])) } }),
  };
}

function sumRates(rates) {
  const numerator = rates.reduce((n, r) => n + r.numerator, 0), denominator = rates.reduce((n, r) => n + r.denominator, 0);
  return { numerator, denominator, value: denominator ? Number((numerator / denominator).toFixed(4)) : null };
}

/** Only authored labels reach a headline total: a pending or held-out case is
 *  never in this list, whatever it scored. */
export const headlineOf = (built) => built.filter((b) => b.kase.set === "headline" && b.kase.status === "authored");

function controlSection(built) {
  return Object.fromEntries(CONTROLS.map((m) => {
    const scored = built.map((b) => b.controls[m.id]);
    const outcomes = scored.flatMap((s) => AXES.flatMap((a) => KINDS.flatMap((k) => s.axes[a][k].outcomes)));
    const total = counts(tally(outcomes));
    const byAxis = Object.fromEntries(AXES.map((a) => {
      const t = counts(tally(scored.flatMap((s) => KINDS.flatMap((k) => s.axes[a][k].outcomes))));
      return [a, { precision: t.precision, recall: t.recall, verdicts: verdicts(t) }];
    }));
    return [m.id, {
      title: m.title, total, verdicts: verdicts(total), byAxis,
      unsupported: scored.reduce((n, s) => n + AXES.reduce((x, a) => x + KINDS.reduce((y, k) => y + s.axes[a][k].unsupported.length, 0), 0), 0),
    }];
  }));
}

function exampleSection(built) {
  const hit = built.find((b) => b.kase.id === EXAMPLE.case);
  if (!hit) return null;
  const pair = (id) => hit.kase.pairs.find((p) => p.id === id);
  const r = pair(EXAMPLE.runtime), l = pair(EXAMPLE.logical);
  if (r.a !== l.a || r.b !== l.b) throw new Error("the example's two pairs must name the same units");
  const { clusters } = hit.record.methods;
  const runtime = clusters.axes.runtime[r.kind].outcomes.find((o) => o.id === r.id);
  const logicalClaimedBy = METHODS.filter((m) => Object.hasOwn(m.claims, "logical")).map((m) => m.id);
  return {
    case: EXAMPLE.case, a: r.a, b: r.b, group: clusters.assignments[r.kind][r.a],
    runtime: { pair: r.id, label: r.label, placed: runtime.placed, rationale: r.rationale },
    logical: { pair: l.id, label: l.label, claimedBy: logicalClaimedBy, rationale: l.rationale },
    holds: r.label === "must-link" && runtime.placed === "together" && l.label === "must-separate" && !logicalClaimedBy.length,
  };
}

export function buildReport(cases) {
  const built = cases.map(buildCase);
  const headline = headlineOf(built);
  const methodsOver = (list) => Object.fromEntries(METHODS.map((m) => [m.id, pool(m, list.map((b) => b.record.methods[m.id]))]));
  const heldOut = built.filter((b) => b.kase.set === "held-out");
  return {
    format: "vibegraph.arch-bench", version: 1, milestone: "1A",
    methods: METHODS.map(({ id, title, source, claims }) => ({ id, title, source, claims })),
    headline: { cases: headline.map((b) => b.kase.id), methods: methodsOver(headline) },
    heldOut: { cases: heldOut.map((b) => b.kase.id), methods: methodsOver(heldOut) },
    example: exampleSection(built),
    controls: { criterion: CONTROL_CRITERION, cases: headline.map((b) => b.kase.id), ...controlSection(headline) },
    shuffles: { seeds: SEEDS, identical: built.every((b) => b.record.shuffles.identical) },
    cases: built.map((b) => b.record),
  };
}
