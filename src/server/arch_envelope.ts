// M-ARCH.1 — the architecture model for one envelope: the contracts
// computed the way the export computes them (quality/facts.ts's options),
// and the package roots read from disk. Kept apart from arch_model.ts so
// that module stays pure.

import { registeredAccess } from "./registered_access.ts";
import { applyArchStore, loadArchStore } from "./arch_store.ts";
import { buildArchModel } from "./arch_model.ts";
import { deriveFileStores } from "./arch_stores.ts";
import { stampHierarchy } from "../shared/arch_hierarchy.ts";
import { readInfraManifests } from "./infra_manifests.ts";
import { cronWords } from "../shared/cron_words.ts";
import { findModelCalls } from "./model_calls.ts";
import { computeThreadContract, type ThreadContract } from "./thread_contract.ts";
import { contractOptsFor } from "./quality/facts.ts";
import type { StackIndex } from "./stack.ts";
import type { ArchModelRecord, CrossingIndexRecord, EntryPoint } from "../shared/protocol.ts";
import { loadConstraints } from "./constraint_store.ts";
import { readObservations } from "./observations.ts";
import { observationsForNode } from "../shared/observations.ts";
import { deriveDataZones } from "./arch_data_zones.ts";
import { loadPlan } from "./plan_store.ts";
import { stampServed } from "./arch_served.ts";
import { stampIdentity } from "./arch_identity.ts";
import { negativeGlobs } from "./operation_vocab.ts";
import { recordModelSource } from "./model_source.ts";
import { listSpecs } from "./software_store.ts";
import { declaredTopology } from "./arch_label_drift.ts";
import { claimEdges, loadClaims } from "./claim_store.ts";
import { stampBrokerClaims } from "./broker_claims.ts";
import { declaredFeeds, feedEdges } from "./topology_feeds.ts";
import { observedOps, withObserved } from "./trace_runs.ts";
import { linesReader } from "./node_scope.ts";
import { planOwnerOf } from "./arch_plan_split.ts";
import { runsInForProject } from "./runs_in_project.ts";
import { browserHalves } from "./arch_runs_in.ts";
import { dataZonesForProject } from "./data_zones.ts";
import { fileZoneBoxes } from "./arch_file_zones.ts";
import { cannotStartNote, missingByFile, missingImports } from "./missing_imports.ts";
import { importGraph, workspacePackages } from "./import_graph.ts";

// 2026-10-29: moved to manifest_dirs.ts, so the process identity reads it without this module
import { manifestDirsFor } from "./manifest_dirs.ts";
import { scheduledFiles } from "./schedules.ts";
import { callersIndex } from "./same_origin.ts";
export { manifestDirsFor };

export interface ArchEnvelopeLike {
  files: Record<string, { nodes?: any[]; language?: string }>;
  entryPoints: EntryPoint[];
  threads: Array<{ entryPointId?: string | null; filesReached?: string[] } & Record<string, any>>;
}

export function archModelForEnvelope(
  env: ArchEnvelopeLike, stack: StackIndex, crossings: CrossingIndexRecord | null, root: string | null,
  contractFor?: (ep: string) => ThreadContract | null,
  /** `incomplete`: what the caller's own pass could not do (server.ts: a
   *  failed thread extraction or stack index), stamped beside this one's own */
  opts2: { applyStore?: boolean; incomplete?: string[] } = {},
): ArchModelRecord {
  // 2026-10-21 — every pass below that fails is said, never swallowed: a
  // model built without the code's store calls read every claim as plan-only
  // in the Brief review and was written over the exported map
  const failed = [...(opts2.incomplete ?? [])];
  if (env.entryPoints.length && !env.threads.length) failed.push(`no threads: ${env.entryPoints.length} entry point(s) and none traced, so no call is charged to a process`);
  const built = derivedArchModel(env, stack, crossings, root, contractFor, failed);
  if (failed.length) built.incomplete = failed;
  const derived = recordModelSource(built, { files: env.files, stack, threads: env.threads });
  // M-ARCH.4 — the stated half and any pending proposal, each element
  // keeping its source. The server holds the derived model apart so a
  // ratify/reject re-applies without re-deriving.
  return opts2.applyStore === false || !root ? derived : applyArchStore(derived, loadArchStore(root), root);
}

function derivedArchModel(
  env: ArchEnvelopeLike, stack: StackIndex, crossings: CrossingIndexRecord | null, root: string | null,
  contractFor?: (ep: string) => ThreadContract | null,
  failed: string[] = [],
): ArchModelRecord {
  const why = (what: string, e: unknown) => failed.push(`${what}: ${(e as Error)?.message ?? e}`);
  const opts = contractOptsFor(env as never, stack);
  const threadByEp = new Map(env.threads.filter((t) => t.entryPointId).map((t) => [t.entryPointId as string, t]));
  const memo = new Map<string, ThreadContract | null>();
  const compute = contractFor ?? ((ep: string) => {
    if (memo.has(ep)) return memo.get(ep)!;
    const t = threadByEp.get(ep);
    let c: ThreadContract | null = null;
    try { c = t ? computeThreadContract(t as never, opts as never) : null; } catch { c = null; }
    memo.set(ep, c);
    return c;
  });
  // 2026-10-28: a call made from the browser leaves from the app's browser half
  let placed: ReturnType<typeof runsInForProject>["byFile"] = {};
  try { placed = runsInForProject(root, env).byFile; } catch (e) { why("where code runs not read", e); }
  const halves = browserHalves((f) => placed[f]?.where);
  let infra: ReturnType<typeof readInfraManifests>["facts"] = [];
  if (root) { try { infra = readInfraManifests(root).facts; } catch { infra = []; } }
  // PLAN-M-EXPLAIN E3: a workflow's own `on.schedule`, in words, for its box
  const committedSchedules = new Map<string, string[]>();
  for (const f of infra) {
    if (f.kind !== "schedule" || !/^\.github\/workflows\//.test(f.file)) continue;
    const expr = (f.detail ?? "").replace(/^cron\s+/, "");
    committedSchedules.set(f.file, [...(committedSchedules.get(f.file) ?? []), cronWords(expr, { utc: true }) ?? `on ${expr}`]);
  }
  let modelCalls: ReturnType<typeof findModelCalls> = [];
  try { modelCalls = findModelCalls(env.files as never); } catch (e) { why("model calls not read", e); }
  const built = halves.addTo(buildArchModel({
    committedSchedulesOf: (f) => committedSchedules.get(f) ?? [],
    modelCalls,
    boxFor: halves.boxFor,
    whereRuns: (f) => placed[f]?.where as "browser" | "server" | "both" | undefined,
    entryPoints: env.entryPoints,
    threads: env.threads,
    stack: stack as never,
    crossings,
    contractFor: compute,
    fileOfNode: opts.fileOfNode,
    manifestDirs: manifestDirsFor(root, Object.keys(env.files)),
    languageOf: (f) => (typeof env.files[f]?.language === "string" ? env.files[f].language! : null),
    signalsOf: (f) => ((env.files[f] as { programSignals?: string[] } | undefined)?.programSignals ?? []),
    // 2026-11-03 (M-DECLARED.4): the agreed schedules (.vibegraph/schedule.json)
    scheduledOf: (() => { const m = scheduledFiles(root); return (f: string) => m.get(f) ?? []; })(),
    // 2026-10-12 — the agreed plan's processes divide a shared box (arch_plan_split.ts)
    planOwner: (() => { if (!root) return undefined; try { return planOwnerOf(loadPlan(root), Object.keys(env.files), env.entryPoints); } catch { return undefined; } })(),
    // M-ARCH.3 — the payload lens's inputs.
    nodeFor: opts.nodeFor,
    fileNodes: (f) => (env.files[f]?.nodes as never) ?? null,
    // 2026-12-09: who calls a project function, from the linker's reference edges (a URL a funnel takes as a parameter)
    callersOf: callersIndex(env.files as never),
    // M-BROKER.5: the helper that builds a broker's command, read from its returns
    fileIr: (f) => (env.files[f] as never) ?? null,
    ...(root ? { readLines: linesReader(root) } : {}),
    constraints: root ? loadConstraints(root) : [],
    observedFor: (() => {
      if (!root) return undefined;
      let store: ReturnType<typeof readObservations> | null = null;
      try { store = readObservations(root); } catch { store = null; }
      if (!store || !Object.keys(store.runs ?? {}).length) return undefined;
      return (file: string, nodeId: string) => observationsForNode(store as never, file, nodeId);
    })(),
  }));
  // 2026-10-28: a process box whose own file imports what is not in the tree cannot start
  try {
    const missing = missingByFile(missingImports(importGraph(env.files as never, root ? workspacePackages(root) : []), root));
    for (const n of built.nodes) {
      if (n.kind !== "cluster" || !(n.runtime || n.id.startsWith("cluster:process:"))) continue;
      const files = [...new Set((n.entryPoints ?? []).map((ep) => env.entryPoints.find((e) => e.id === ep)?.file).filter((f): f is string => !!f))];
      const ms = files.flatMap((f) => missing.get(f) ?? []);
      if (ms.length) { n.notes = [...(n.notes ?? []), `It ${cannotStartNote(ms)}.`]; n.sublabel = `${n.sublabel} · cannot start`; }
    }
  } catch (e) { why("missing imports not read", e); }
  // 2026-10-06 — which processes answer calls from outside (arch_served.ts).
  const model = stampIdentity(stampServed(built, env.entryPoints, env.files as never), env.files as never, env.threads, crossings);
  // Shared file stores (a directory several processes use through an
  // environment variable) — derived from the IR and the .env examples.
  if (!root) return stampHierarchy(model);
  // M-BROKER.5 — the readings of what a broker is handed (broker_claims.ts)
  try { stampBrokerClaims(model, loadClaims(root).claims, linesReader(root)); } catch (e) { why("broker readings not read", e); }
  const stores = deriveFileStores({ files: env.files as never, infra, threads: env.threads, model });
  // 2026-10-02 — the zones of the data stores the code writes, reads and watches
  let zones: ReturnType<typeof deriveDataZones> = { nodes: [], edges: [], notes: [] };
  let specs: ReturnType<typeof listSpecs> = [];
  try { specs = listSpecs(root); } catch { specs = []; }
  try { zones = deriveDataZones({ files: env.files, threads: env.threads, stack, model, plan: loadPlan(root), negative: negativeGlobs(root), registered: registeredAccess(root), declared: declaredTopology(root).topology, specs }); } catch (e) { why("data zones not derived", e); }
  // 2026-10-28: the file-cache folders and SQL schemas the code reads and writes
  let fileZones: ReturnType<typeof fileZoneBoxes> = { nodes: [], edges: [], notes: [] };
  try { fileZones = fileZoneBoxes(dataZonesForProject(root, env), { nodes: [...model.nodes, ...stores.nodes] }, env.threads); } catch (e) { why("file and SQL zones not derived", e); }
  const extra = { nodes: [...stores.nodes, ...zones.nodes, ...fileZones.nodes], edges: [...stores.edges, ...zones.edges, ...fileZones.edges], notes: [...stores.notes, ...zones.notes, ...fileZones.notes] };
  // 2026-11-13: data operations credited to no process, so a thin map says it is thin
  const dataOperations = (zones.unplaced ?? 0) + (fileZones.unplaced ?? 0);
  const counted = dataOperations ? { ...model, unplaced: { ...model.unplaced, dataOperations } } : model;
  if (!extra.nodes.length) return stampHierarchy(counted);
  const withZones = { ...counted, nodes: [...counted.nodes, ...extra.nodes], edges: [...counted.edges, ...extra.edges], notes: [...counted.notes, ...extra.notes] };
  // 2026-10-08 — what a person agreed the code does at run time (claim_store.ts)
  let claimed: ArchModelRecord["edges"] = [];
  try { claimed = claimEdges(root, withZones, linesReader(root)); } catch (e) { claimed = []; why("ratified claims not read", e); }
  // and what the project's topology declares it reaches at run time (topology_feeds.ts)
  try { claimed = [...claimed, ...feedEdges(declaredFeeds(declaredTopology(root).topology, withZones, loadPlan(root), env.files), withZones)]; } catch (e) { why("declared feeds not read", e); }
  const known = claimed.length ? { ...withZones, edges: [...withZones.edges, ...claimed] } : withZones;
  // and what recorded runs saw (trace_runs.ts): confirmed, or observed
  let runs: ReturnType<typeof observedOps> = [];
  try { runs = observedOps(root, known); } catch (e) { runs = []; why("recorded runs not read", e); }
  return stampHierarchy(withObserved(known, runs));
}
