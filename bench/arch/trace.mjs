// One project followed from the walk to the exported system map: how many
// files, entry points and edges survive each step, and which ids stop there.
// README.md ("Where things stop") says why, function by function.

import { contractOptsFor } from "../../src/server/quality/facts.ts";
import { buildSystemMap } from "../../src/server/system_map.ts";
import { computeThreadContract } from "../../src/server/thread_contract.ts";

/** Steps as counts, each with the ids that were in the step before and are not in this one. */
function steps(list) {
  return list.map(([stage, set], i) => ({
    stage, count: set.size,
    dropped: i ? [...list[i - 1][1]].filter((x) => !set.has(x)).sort() : [],
  }));
}

export function traceCase(env, derived, eligible, analysis) {
  const { applied, crossings, stack } = derived;
  const map = buildSystemMap(applied, { title: "project", entryPoints: env.entryPoints });
  const text = JSON.stringify(map);

  const inCluster = new Map(analysis.clusters.flatMap((c) => c.entryPoints.map((ep) => [ep, c.id])));
  const inFacts = new Set(analysis.factGroups.flatMap((g) => g.clusters));
  const inHierarchy = new Set(applied.nodes.filter((n) => n.kind === "cluster" && n.group).map((n) => n.id));
  const mapped = new Map(map.entryPoints.filter((e) => e.process).map((e) => [e.id, e.process]));
  const threaded = env.threads.filter((t) => t.entryPointId).map((t) => t.entryPointId);
  const where = (eps, clusters) => new Set(eps.filter((ep) => clusters.has(inCluster.get(ep))));
  const all = new Set(analysis.clusters.map((c) => c.id));
  const filesOf = (eps) => new Set([...eps].flatMap((ep) => analysis.filesOf(ep)));

  const eps = env.entryPoints.map((e) => e.id);
  const onThread = eligible.entryPoints.filter((ep) => threaded.includes(ep));
  const entryPoints = steps([
    ["discovered", new Set(eps)],
    ["not a test", new Set(eligible.entryPoints)],
    ["on a thread", new Set(onThread)],
    ["in a cluster", where(onThread, all)],
    ["in a fact group", where(onThread, inFacts)],
    ["in the hierarchy", where(onThread, inHierarchy)],
    ["in the system map, with its process", new Set([...mapped.keys()])],
  ]);
  const files = steps([
    ["seen", new Set(eligible.modules.map((m) => m.id))],
    ["parsed", new Set(eligible.modules.filter((m) => m.parsed).map((m) => m.id))],
    ["on a thread", filesOf(onThread)],
    ["reached by a cluster", filesOf(where(onThread, all))],
    ["reached by a fact group", filesOf(where(onThread, inFacts))],
    ["reached by a group of the hierarchy", filesOf(where(onThread, inHierarchy))],
    ["named in the system map", new Set(eligible.modules.map((m) => m.id).filter((f) => text.includes(f)))],
  ]);
  return {
    files, entryPoints,
    edges: traceEdges(env, stack, crossings, applied, map, onThread),
    fileStates: fileStates(eligible, analysis),
  };
}

/** The three states a file can be in, kept apart: only the last is on the map. */
export function fileStates(eligible, analysis) {
  const placed = new Set(analysis.clusters.flatMap((c) => c.entryPoints.flatMap((ep) => analysis.filesOf(ep))));
  return {
    "not-parsed": eligible.modules.filter((m) => !m.parsed).map((m) => ({ id: m.id, reason: m.reason })),
    "parsed-unassigned": eligible.modules.filter((m) => m.parsed && !placed.has(m.id)).map((m) => m.id),
    placed: eligible.modules.filter((m) => m.parsed && placed.has(m.id)).map((m) => m.id),
  };
}

function traceEdges(env, stack, crossings, applied, map, onThread) {
  const opts = contractOptsFor(env, stack);
  const threadOf = new Map(env.threads.map((t) => [t.entryPointId, t]));
  const nodeOf = (file, id) => (env.files[file]?.nodes ?? []).find((n) => n.id === id);
  // a call site reads as `file · name`, with its line apart, so two are told apart
  const site = (file, id, label) => `${file ?? "?"}:${nodeOf(file, id)?.line ?? "?"} ${label}`;
  const calls = new Set(), named = new Set();
  for (const ep of onThread) {
    for (const x of computeThreadContract(threadOf.get(ep), opts).externals) {
      const file = x.file ?? (x.irNodeId ? opts.fileOfNode(x.irNodeId) : null);
      const id = site(file, x.irNodeId, x.label);
      calls.add(id);
      if (x.tool) named.add(id);
    }
  }
  const uses = applied.edges.filter((e) => e.kind === "uses" && !e.to.startsWith("zone:"));
  // an edge keeps at most eight call sites: past that the ids below are a floor
  const refsCapped = applied.edges.some((e) => e.count > e.refs.length);
  const refSite = (list) => new Set(list.flatMap((e) => e.refs.map((r) => `${r.file}|${r.nodeId}`)));
  const drawnCalls = refSite(uses);
  const drawn = new Set();
  for (const ep of onThread) {
    for (const x of computeThreadContract(threadOf.get(ep), opts).externals) {
      const file = x.file ?? (x.irNodeId ? opts.fileOfNode(x.irNodeId) : null);
      if (x.tool && drawnCalls.has(`${file}|${x.irNodeId}`)) drawn.add(site(file, x.irNodeId, x.label));
    }
  }
  const hops = new Map();
  for (const ep of onThread) for (const h of crossings.byThread[ep] ?? []) hops.set(`${h.file}|${h.nodeId}|${h.path}`, h);
  const drawnHops = refSite(applied.edges.filter((e) => e.kind !== "uses"));
  const hopId = (h) => `${h.kind ?? "http"} ${site(h.file, h.nodeId, h.path)}`;
  const list = [...hops.values()];
  return {
    calls: steps([["calls that leave the project", calls], ["a rule names the tool", named], ["drawn on a model edge", drawn]]),
    crossings: steps([
      ["crossings on a thread", new Set(list.map(hopId))],
      ["matched to an entry point", new Set(list.filter((h) => h.targets.length).map(hopId))],
      ["drawn between two boxes", new Set(list.filter((h) => drawnHops.has(`${h.file}|${h.nodeId}`)).map(hopId))],
    ]),
    model: { edges: applied.edges.map((e) => e.id).sort(), inSystemMap: map.edges.length, refsCapped },
  };
}
