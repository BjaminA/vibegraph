// The architecture map's model for Real / Plan / Overlay at the lens's LEVEL
// (2026-10-06, system views; moved out of SystemView). Real is the derived
// model said in the plan's and the topology's words (arch_real.ts); Overlay
// is that same model with the plan on it, matched by identity (arch_plan.ts);
// every mode is simplified to the level the lens reads as (arch_levels.ts).

import { useMemo } from "react";
import type { Node, Edge } from "@xyflow/react";
import type { ArchModelRecord } from "../../shared/protocol";
import type { PlanState } from "../usePlanState";
import type { Topology } from "../../shared/topology_types";
import { enrichReal, type RealFlow, type RealInputs } from "./arch_real";
import { atLevel, levelOf } from "./arch_levels";
import { planModel, overlayModel, ghostPlannedEdges, type PlanDrawOpts, type PlanView } from "./arch_plan";
import { buildArchLayout, ARCH_LENSES, type ArchLens } from "./archLayout";
import { nodeIO, mergeVocabulary, CORE_VOCABULARY, type Vocabulary } from "../../shared/node_io";
import { chipEdges } from "./edgeChips";
import { NO_HIDE, type EdgeHide, type EdgeClass } from "./edgeClass";

interface ThreadLike { entryPointId: string | null; nodes: any[] }

export function useMapModel(opts: {
  on: boolean; architecture: ArchModelRecord | null; lens: string; planView: PlanView; planState: PlanState;
  planOpen: ReadonlySet<string>; topology: Topology | null; threads: ThreadLike[]; inventory?: RealInputs["inventory"];
  /** 2026-10-27: the roadmap whose stages are chipped on what they build */
  roadmap?: PlanDrawOpts["roadmap"];
}) {
  const { on, architecture, lens, planView, planState, planOpen, topology, threads, inventory = null, roadmap = null } = opts;
  const { plan, reconcile } = planState;
  const level = levelOf(lens);
  const real = useMemo(() => (on && architecture ? enrichReal(architecture, { plan, rec: reconcile, topology, threads, inventory }) : null),
    [on, architecture, plan, reconcile, topology, threads, inventory]);
  const planMapModel = useMemo(() => {
    if (!on || planView === "real" || !plan) return null;
    return planView === "plan" || !real
      ? planModel(plan, reconcile, { expanded: planOpen, roadmap })
      : overlayModel(real, plan, reconcile, { expanded: planOpen, roadmap });
  }, [on, planView, plan, reconcile, real, planOpen, roadmap]);
  const drawn = useMemo(() => (planMapModel ? atLevel(planMapModel, level, { plan: planView === "plan" }) : real ? atLevel(real, level) : null),
    [planMapModel, real, level, planView]);
  // 2026-12-04 (plan feedback 4): the planned threads join the Flows list, so
  // choosing one lights its path across the boxes
  const planPaths = planMapModel?.planPaths ?? [];
  const flows: RealFlow[] = useMemo(() => (planView === "plan" ? planPaths : [...(real?.realFlows ?? []), ...(planView === "overlay" ? planPaths : [])]),
    [planView, planPaths, real]);
  // VibeGraph's words plus the project's own (carried on the envelope's model)
  const vocab: Vocabulary = useMemo(() => (architecture?.vocabulary?.length ? mergeVocabulary({ words: architecture.vocabulary }).vocab : CORE_VOCABULARY), [architecture]);
  return { real, planMapModel, drawn, level, flows, vocab };
}

/** The archLayout lens a map-model lens draws through. */
const asArchLens = (lens: string): ArchLens => (ARCH_LENSES.includes(lens as ArchLens) ? (lens as ArchLens) : "overview");

/** Lay out the drawn model: the Plan view keeps every edge (its own picture);
 *  Real and Overlay go through the lens like the derived map always has. */
export function layoutMap(drawnIn: ArchModelRecord, lens: string, planView: PlanView, vocab: Vocabulary = CORE_VOCABULARY, hide: EdgeHide = NO_HIDE): { nodes: Node[]; edges: Edge[]; hiddenTools?: string[]; hiddenClusters?: string[]; classCounts?: Record<EdgeClass | "unsure", number> } {
  // At Detail each card carries its process words (node_io.ts); the card's
  // height is measured with them, so the router routes around them.
  const drawn = levelOf(lens) === "detail"
    ? { ...drawnIn, nodes: drawnIn.nodes.map((n) => ({ ...n, ioWords: nodeIO(drawnIn, n.id, vocab).process.map((p) => ({ id: p.word, label: p.label, accent: p.accent, icon: p.icon })) })) }
    : drawnIn;
  // `chips`: the router keeps each edge's chip row free, not just its label (edgeChips.ts)
  if (planView === "plan") {
    const laid = buildArchLayout(drawn, "payloads", { keepPlannedTools: true, chips: true, hide });
    return { ...laid, edges: chipEdges(ghostPlannedEdges(laid.edges, drawn), drawn) };
  }
  // 2026-12-17: the map's filters (MapFilterBar) drop edges from the drawing, never from placement
  const laid = buildArchLayout(drawn, asArchLens(lens), { keepPlannedTools: planView === "overlay", chips: true, hide });
  return { ...laid, edges: chipEdges(planView === "overlay" ? ghostPlannedEdges(laid.edges, drawn) : laid.edges, drawn) };
}
