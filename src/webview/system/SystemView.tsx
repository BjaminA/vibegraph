// System view (M19.2, PLAN-v5 §1) — the discrete 4th view. Renders the
// envelope's system tier as subsystem cards on an L-R react-flow canvas:
// Frontend -> Backend -> Cache/DB/external. Click-to-drill is M19.3.
//
// The thread-interaction mode (M-SI: one card per entry point, an edge where
// one thread reaches another) and the zoom continuum that opened it from a
// thread (M-ZOOM) were removed on 2026-10-20: the architecture map's lenses
// answer the same questions better, and a zoom in the thread view dropped the
// reader here unasked. Two modes: subsystems and the map.

import React, { useEffect, useRef, useState } from "react";
import { ReactFlow, Background, Controls, type Node, type Edge } from "@xyflow/react";
import { Network, Boxes, Map as MapIcon } from "lucide-react";
import type { SystemTier, SystemPlan, EntryPoint, ProjectThread } from "../types";
import { buildSystemLayout } from "./buildSystemLayout";
import { SubsystemNode } from "./SubsystemNode";
import { PlannedSubsystemNode } from "./PlannedSubsystemNode";
import { DraftingGhostCard } from "./DraftingGhostCard";
import { ArchNode } from "./ArchNode";
import { ArchGroupBox } from "./ArchGroupBox";
import { buildArchLayout, layoutBounds, readableViewport } from "./archLayout";
import { ArchEdge } from "./ArchEdge";
import { ArchTraceBar, useArchTrace } from "./ArchTrace";
import { ArchInspector, ArchLegend, ArchLensBar, ArchProposalBar, type MapLens } from "./ArchPanel";
import { isMapLens, legendLens, showsFlows, toolsLensModel, useDataLens } from "./gui_lenses";
import { styleTopologyEdges, traceIds, decisionPositions } from "./arch_topology";
import { useTopologyLens } from "./useTopologyLens";
import { TopologyTraceBar } from "./TopologyTraceBar";
import { journeysModel } from "./arch_journeys";
import type { PlanView } from "./arch_plan";
import { useMapModel, layoutMap } from "./useMapModel";
import { MapFlows, lightFlow } from "./MapFlows";
import { BriefCard } from "./BriefCard";
import type { LitPath } from "./NodeIOCard";
import { PlanViewToggle } from "./PlanViewToggle";
import { usePlanState } from "../usePlanState";
import { ArchProposingCard } from "./ArchProposingCard";
import { ArchBuildingBar } from "./ArchBuildingBar";
import { useArchBuilding } from "./useArchBuilding";
import { MapStages } from "./MapStages";
import { pendingMapOpen, useGuiTask } from "../tasks/guiTasks";
import { useDeferredLayout } from "./useDeferredLayout";
import { LayoutSpinner } from "./LayoutSpinner";
import { useMapFocus } from "./useMapFocus";
import { MeasuredHeights } from "./MeasuredHeights";
import type { ArchModelRecord, ArchNodeRecord, ArchEdgeRecord, ArchGroupRecord } from "../../shared/protocol";

const nodeTypes = {
  subsystem: SubsystemNode,
  plannedSubsystem: PlannedSubsystemNode,
  archNode: ArchNode,
  archGroup: ArchGroupBox,
};
const edgeTypes = { archEdge: ArchEdge };
const EMPTY_LAYOUT: { nodes: Node[]; edges: Edge[]; hiddenTools?: string[]; hiddenClusters?: string[] } = { nodes: [], edges: [] };
/** Above this many edges react-flow draws only what is in the viewport. */
const VISIBLE_ONLY_AT = 200;

/** where the map's first view starts: clear of the toolbar, lens and proposal bars. */
const MAP_INSET = { top: 136, left: 0, pad: 24, right: 64 };
// M-ARCH.2 — "map": the architecture model (clusters, boundary tools,
// protocol edges) under a lens.
type SystemMode = "subsystems" | "map";

interface Props {
  /** 2026-09-28 — the configuration surface, for the Configuration lens. */
  insight?: import("../../shared/protocol").InsightRecord | null;
  system: SystemTier | null;
  /** PLAN-v7 Stage 3 — the proposed architecture (pending or ratified). A
      SIBLING of the honest tier: composed only inside buildSystemLayout,
      never merged into `system`. */
  plan?: SystemPlan | null;
  /** The project's threads (the map's lenses and the topology read them). */
  threads?: ProjectThread[];
  entryPoints?: EntryPoint[];
  /** M19.3 — drill into a thread (endpoint row / effect-edge click). */
  onOpenThread?: (entryPointId: string) => void;
  // M-STACK.3 — the stack facts, so a subsystem card can name the tools
  // behind it instead of a bare kind. Absent = no index (single-file).
  stack?: import("../../shared/protocol").StackIndexRecord | null;
  /** M-XLANG.1 - cross-language hops (the Journeys lens reads them). */
  crossings?: import("../../shared/protocol").CrossingIndexRecord | null;
  /** M19.3 — drill into a subsystem's code (card-body click). */
  onSelectSubsystem?: (subsystemId: string) => void;
  /** M-GF3.2 — the describe round-trip in flight: the description being
      drafted, or null. Mounts the animated drafting placeholder. */
  draftingDescription?: string | null;
  /** M-ARCH.2 — the derived architecture model (envelope `architecture`). */
  architecture?: ArchModelRecord | null;
  /** M-ARCH.4 — the proposal round trip, and the three actions. */
  archPropose?: { busy: boolean; error: string | null; working?: "propose" | "revise" | null };
  onArchAction?: (action: "propose" | "update" | "ratify" | "reject" | "seed-plan", guidance?: string) => void;
  /** 2026-10-05 — a chip asked for a card on the map (a zone, store or
   *  identity → `topo:…`): open the map on it and select it. `n` makes a
   *  repeated click on the same chip a new request. */
  mapFocus?: { id?: string; lens?: string; stage?: string; n: number } | null;
  /** 2026-10-27 (PLAN-M-PLANFLOW C3): the roadmap (pending or ratified); each
   *  stage is chipped on the box of what it `builds` */
  roadmap?: import("../../shared/protocol").BuildPlan | null;
}

/** Fit padding: the top clears the toolbar band and the mode / lens bar that
 *  float over the canvas (a proportional 0.2 put the top cards under both). */
const FIT_PADDING = { top: "150px", bottom: "40px", left: "40px", right: "40px" } as const;

export function SystemView({
  system,
  plan = null,
  threads = [],
  entryPoints = [],
  onOpenThread,
  stack,
  crossings,
  onSelectSubsystem,
  draftingDescription = null,
  architecture = null,
  archPropose,
  onArchAction,
  insight = null,
  mapFocus = null,
  roadmap = null,
}: Props) {
  // The viewport, kept across a Real / Overlay switch (same lens). The plan
  // alone is laid out in its own coordinates, so it keeps its own: carried
  // across, the Real map's pan cut the plan's cards off (2026-10-21).
  const keptView = useRef<{ key: string; vp: { x: number; y: number; zoom: number } } | null>(null);
  // Nothing remembered (or Subsystems remembered on a project with no
  // subsystem tier): the project's map, never an empty canvas.
  const [modeRaw, setMode] = useState<SystemMode>(() => {
    // a remembered "threads" (the removed thread-interaction mode) opens the map
    try { const m = localStorage.getItem("vg-system-mode"); return m === "threads" || m === "map" ? "map" : "subsystems"; } catch { return "subsystems"; }
  });
  const mode: SystemMode = modeRaw === "subsystems" && !(system?.subsystems.length || plan?.subsystems.length) && architecture?.nodes.length ? "map" : modeRaw;
  const persistMode = (next: SystemMode) => {
    try {
      localStorage.setItem("vg-system-mode", next);
    } catch {
      /* ignore */
    }
    return next;
  };
  const showSubsystems = () => setMode(persistMode("subsystems"));
  const toggleMap = () => setMode((m) => persistMode(m === "map" ? "subsystems" : "map"));
  // 2026-10-21 — a finished task opened from the bubble over the chat button
  // (tasks/TaskBubble.tsx): the Brief and the groups are decided on the map
  useEffect(() => {
    const h = () => setMode(persistMode("map"));
    if (pendingMapOpen()) h(); // asked for before this view mounted
    document.addEventListener("vg-open-task", h);
    return () => document.removeEventListener("vg-open-task", h);
  }, []);
  const [lens, setLensState] = useState<MapLens>(() => {
    try {
      const l = localStorage.getItem("vg-arch-lens") as MapLens | null;
      return isMapLens(l) ? l : "overview";
    } catch {
      return "overview";
    }
  });
  const setLens = (l: MapLens) => {
    setLensState(l);
    try { localStorage.setItem("vg-arch-lens", l); } catch { /* ignore */ }
  };
  // Measured card heights for the subsystem stack (MeasuredHeights).
  const [cardHeights, setCardHeights] = useState<Map<string, number> | null>(null);
  const onHeights = React.useCallback((m: Map<string, number>) => {
    setCardHeights((prev) => (prev && prev.size === m.size && [...m].every(([k, v]) => prev.get(k) === v) ? prev : m));
  }, []);
  const [archSelected, setArchSelected] = useState<{ node: ArchNodeRecord } | { edge: ArchEdgeRecord } | { group: ArchGroupRecord } | null>(null);

  // 2026-10-02 — the DECLARED topology (Resources / Decisions lenses, trace overlay).
  const { topo, hasTopology, topoMapModel, topoDrawn, traceName, setTraceName, traceIndex, setTraceIndex } = useTopologyLens({
    lens, onMap: mode === "map", threads,
    selectedNodeId: archSelected && "node" in archSelected ? archSelected.node.id : null,
    derived: architecture,
  });
  // 2026-09-30 — the hypothetical plan: Real / Plan / Overlay (arch_plan.ts).
  const planState = usePlanState();
  const [planViewRaw, setPlanView] = useState<PlanView>("real");
  const planView: PlanView = planState.plan ? planViewRaw : "real";
  // Which boxes show their planned threads (the "N threads" chip toggles it).
  const [planOpen, setPlanOpen] = useState<ReadonlySet<string>>(new Set());
  const onTogglePlanFlows = React.useCallback((id: string) => {
    setPlanOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }, []);
  // 2026-10-06 — Real / Plan / Overlay in the project's words, at the lens's level (useMapModel).
  const { real: realMap, planMapModel, drawn, flows, vocab } = useMapModel({
    on: mode === "map", architecture, lens, planView, planState, planOpen, topology: topo.model?.topology ?? null, threads, inventory: topo.inventory ?? null, roadmap,
  });
  const [flowOn, setFlowOn] = useState<string | LitPath | null>(null); // a flow's id, or an In / Out row's path
  const [stageLit, setStageLit] = useState<string | null>(null); // 2026-10-27: a roadmap stage lit (MapStages.tsx); a flow outranks it
  // 2026-10-21 — the groups task is the server's (tasks/guiTasks.ts): its working
  // state outlives a reload or a closed panel; proposed groups are SHOWN the
  // moment they arrive (an architecture proposal, or the Brief's groups-first
  // step): their boxes lit, the rest dimmed, so a person ratifies what they see
  const groupsTask = useGuiTask("groups");
  const proposing = archPropose?.working ?? (groupsTask?.state === "running" ? "propose" : null);
  const proposed = (architecture?.groups ?? []).filter((g) => g.source === "proposed");
  const proposedKey = proposed.map((g) => `${g.id}:${g.wraps.join(",")}`).join("|");
  const shownProposal = useRef("");
  useEffect(() => {
    if (proposedKey === shownProposal.current) return;
    shownProposal.current = proposedKey;
    const boxes = [...new Set(proposed.flatMap((g) => g.wraps))];
    if (boxes.length) { setMode(persistMode("map")); setFlowOn({ nodes: boxes, edges: [] }); }
  }, [proposedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // What is on screen. The canvas remounts when it changes, so fitView re-runs
  // for the new graph's coordinates (fitView only fits on mount, and the
  // subsystem vs thread layouts occupy different coordinate spaces). PLAN-v7
  // Stage 3: the ghost count joins it so a plan arriving / clearing also
  // re-fits — ghosts land in view, not off-canvas.
  const flowView = `${mode}:${mode === "map" ? `${lens}:${planView}` : ""}:${plan ? plan.subsystems.length : 0}`;
  const keptKey = `${lens}:${planView === "plan" ? "plan" : "real"}`;
  // The size the next layout will be — above LAYOUT_DEFER_AT it is computed
  // after a paint, behind a spinner (useDeferredLayout).
  const layoutSize = topoDrawn ? topoDrawn.nodes.length + topoDrawn.edges.length
    : drawn ? drawn.nodes.length + drawn.edges.length
    : mode === "map" && architecture ? architecture.nodes.length + architecture.edges.length : 0;
  const dataLens = useDataLens(mode === "map" && lens === "data");
  const laidOut = useDeferredLayout((): { nodes: Node[]; edges: Edge[]; hiddenTools?: string[]; hiddenClusters?: string[] } => {
    if (topoMapModel && topoDrawn) {
      // Every drawn edge kept: a grant, a yes / no branch and an evidence read.
      const laid = buildArchLayout(topoDrawn, "payloads", { keepAll: true, placeEdges: topoMapModel.edges, ...(lens === "decisions" ? { fixed: decisionPositions(topoDrawn) } : {}) }); // a zone no one may touch still matters
      const lit = traceName && topo.model ? traceIds(topo.model.topology, topo.traces.find((t) => t.name === traceName)?.steps[traceIndex]) : null;
      return {
        ...laid,
        edges: styleTopologyEdges(laid.edges, topoDrawn),
        nodes: lit && lit.size ? laid.nodes.map((n) => ({ ...n, data: { ...n.data, lit: lit.has(n.id), dim: !lit.has(n.id) } })) : laid.nodes,
      };
    }
    if (planMapModel && drawn) return layoutMap(drawn, lens, planView, vocab);
    if (mode === "map") {
      // 2026-09-29 — the Journeys lens draws pages and the links between
      // them through the Flows pipeline; it needs no architecture model.
      if (lens === "journeys") return buildArchLayout(journeysModel(entryPoints, crossings), "flows");
      if (!architecture) return { nodes: [], edges: [] };
      const own = toolsLensModel(lens, architecture, insight, dataLens); if (own) return buildArchLayout(own, "tools"); // Configuration, Data (gui_lenses.ts)
      return drawn ? layoutMap(drawn, lens, "real", vocab) : buildArchLayout(architecture, lens === "resources" || lens === "decisions" ? "overview" : lens as Parameters<typeof buildArchLayout>[1]);
    }
    // PLAN-v7 Stage 3 — compose honest + planned at render. A plan can exist
    // over an EMPTY honest tier (3b greenfield): the ghost architecture is
    // the whole view then.
    if (system || plan) return buildSystemLayout(system ?? { subsystems: [], edges: [] }, plan, cardHeights ?? undefined);
    return { nodes: [], edges: [] };
  }, [mode, system, plan, threads, entryPoints, crossings, architecture, lens, cardHeights, insight, dataLens, planMapModel, drawn, planView, vocab, topoMapModel, topoDrawn, traceName, traceIndex, topo], layoutSize, flowView);
  const base = laidOut.value ?? EMPTY_LAYOUT;
  // A chip's request for a card on the map (useMapFocus).
  const flowRef = useMapFocus({
    request: mapFocus, nodes: base.nodes, toMap: () => setMode("map"),
    toResources: () => { if (lens !== "resources") setLens("resources"); }, select: setArchSelected,
    toLens: (l) => setLens(l as MapLens), toStage: (s) => { setFlowOn(null); if (planState.plan) setPlanView("overlay"); setStageLit(s); },
  });

  // Inject the drill-down callback into each node's data (react-flow custom
  // nodes receive only `data`): subsystem endpoint rows AND thread nodes both
  // open a thread via onOpenThread.
  const trace = useArchTrace(mode === "map" ? architecture : null, base);
  const traced = mode === "map" ? trace.decorate(base.nodes, base.edges) : base;
  const decorated = mode === "map" && flowOn && !topoMapModel
    ? lightFlow(traced.nodes, traced.edges, typeof flowOn === "string" ? flows.find((f) => f.id === flowOn) : flowOn, (id) => realMap?.nodes.find((n) => n.id === id)?.storeOf)
    : traced;
  // 2026-10-27: what a live build touches, and what the code just added (useArchBuilding.ts)
  // and a lit roadmap stage; it also hands every card its callbacks
  const built = useArchBuilding({ on: mode === "map" && !topoMapModel, roadmap, plan: planState.plan, reconcile: planState.reconcile, real: realMap, planView, viewKey: `${lens}:${planView}`, nodes: decorated.nodes, edges: decorated.edges, stage: flowOn ? null : stageLit, extra: { onOpenThread, stack, onTogglePlanFlows } });
  const { nodes, edges } = built;
  const wrapRef = useRef<HTMLDivElement>(null);
  const labelOf = (id: string) => (base.nodes.find((n) => n.id === id)?.data as { node?: ArchNodeRecord } | undefined)?.node?.label ?? id;

  const handleEdgeClick = (_: React.MouseEvent, edge: Edge) => {
    if (mode === "map") {
      const e = (edge.data as { edge?: ArchEdgeRecord } | undefined)?.edge;
      if (e) setArchSelected({ edge: e });
      return;
    }
    const d = edge.data as { kind?: string; viaThreads?: string[] } | undefined;
    if (d?.kind === "effect" && d.viaThreads?.length) onOpenThread?.(d.viaThreads[0]);
  };

  const handleNodeClick = (_: React.MouseEvent, n: Node) => {
    if (mode === "map") {
      if (trace.actions.pick(n.id)) return;
      const d = n.data as { node?: ArchNodeRecord; group?: ArchGroupRecord } | undefined;
      if (d?.node) setArchSelected({ node: d.node });
      else if (d?.group) setArchSelected({ group: d.group });
      return;
    }
    // PLAN-v7 Stage 3 — a planned subsystem has no code to drill into yet;
    // the honest drill-down is for built subsystems only.
    if (n.type === "plannedSubsystem") return;
    onSelectSubsystem?.(n.id);
  };

  const hasSubsystems = !!system && system.subsystems.length > 0;
  const hasThreads = threads.length > 0;
  // PLAN-v7 Stage 3 — a planned architecture makes the canvas meaningful even
  // when nothing honest exists yet (3b greenfield: all-ghost view).
  const hasPlanned = !!plan && plan.subsystems.length > 0;
  const hasArch = !!architecture && architecture.nodes.length > 0;

  // Genuinely-empty project (single-file mode): no canvas, no toggle.
  // M-GF3.2 — while a describe round-trip is in flight (3b greenfield: this
  // is exactly the blank case), the drafting placeholder replaces the empty
  // copy: the wait has a face.
  if (!hasSubsystems && !hasThreads && !hasPlanned && !hasArch) {
    return (
      <div
        className="vg-system-empty"
        data-system-empty
        style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          justifyContent: "center", height: "100%", gap: 12,
          color: "var(--text-secondary)",
        }}
      >
        {draftingDescription ? (
          <DraftingGhostCard description={draftingDescription} />
        ) : (
          <>
            <Network size={32} strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
            <div style={{ fontFamily: "var(--font-ui)", fontSize: "var(--fs-14)" }}>
              No system tier yet
            </div>
            <div style={{ fontFamily: "var(--font-ui)", fontSize: "var(--fs-12)", color: "var(--text-muted)" }}>
              Open a project (directory) to see how its subsystems connect.
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="vg-system-view" data-system-view data-system-mode={mode}
      // Keyboard (reviews/m-arch/COMPARE.md): Tab reaches a card, Enter opens it
      // exactly as a click does.
      onKeyDown={(ev) => {
        if (mode !== "map" || ev.key !== "Enter") return;
        const el = (ev.target as HTMLElement).closest?.(".react-flow__node") as HTMLElement | null;
        const n = el ? nodes.find((x) => x.id === el.dataset.id) : undefined;
        if (n) { ev.preventDefault(); handleNodeClick(ev as unknown as React.MouseEvent, n); }
      }}
      // While a model drafts groups, the processes it is grouping breathe
      // (motion.css, vg-arch-proposing); the attribute goes with the reply.
      data-arch-proposing={mode === "map" && proposing ? proposing : undefined}
      style={{ width: "100%", height: "100%", position: "relative" }}>
      {/* Mode toggle — top-left of the canvas (mirrors the thread-view
          orientation toggle), clear of the breadcrumb. */}
      <button
        data-system-mode-toggle
        data-mode={mode}
        data-active={mode === "subsystems" ? "true" : "false"}
        onClick={showSubsystems}
        title="Subsystems — the system tier's cards: frontend, backend, stores, external services"
        style={{
          position: "absolute",
          // Below the toolbar however far it wraps (overlap pass).
          top: "max(84px, calc(var(--vg-toolbar-bottom, 43px) + 8px))",
          left: 12,
          zIndex: 30,
          display: "flex",
          alignItems: "center",
          gap: 6,
          // shown as the Architecture button shows itself when it is the one open
          background: mode === "subsystems"
            ? "color-mix(in oklab, var(--accent-thread) 18%, var(--bg-node))"
            : "color-mix(in oklab, var(--bg-node) 90%, transparent)",
          border: `1px solid ${mode === "subsystems" ? "var(--accent-thread)" : "var(--border-edge)"}`,
          borderRadius: 8,
          padding: "5px 10px",
          color: mode === "subsystems" ? "var(--text-primary)" : "var(--text-secondary)",
          fontFamily: "var(--font-ui)",
          fontSize: "var(--fs-11)",
          cursor: "pointer",
          backdropFilter: "blur(6px)",
          WebkitBackdropFilter: "blur(6px)",
        }}
      >
        <Boxes size={14} strokeWidth={1.5} />
        Subsystems
      </button>

      {/* M-ARCH.2 — the architecture map: clusters, boundary tools and the
          protocol on every edge, all derived from the IR. */}
      <button
        data-system-arch-toggle
        data-active={mode === "map" ? "true" : "false"}
        onClick={toggleMap}
        title={mode === "map" ? "Leave the architecture map" : "Architecture map — clusters, tools and the protocol on every edge, derived from the code"}
        style={{
          position: "absolute", top: "max(84px, calc(var(--vg-toolbar-bottom, 43px) + 8px))", left: 132, zIndex: 30,
          display: "flex", alignItems: "center", gap: 6,
          background: mode === "map"
            ? "color-mix(in oklab, var(--accent-thread) 18%, var(--bg-node))"
            : "color-mix(in oklab, var(--bg-node) 90%, transparent)",
          border: `1px solid ${mode === "map" ? "var(--accent-thread)" : "var(--border-edge)"}`,
          borderRadius: 8, padding: "5px 10px",
          color: mode === "map" ? "var(--text-primary)" : "var(--text-secondary)",
          fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)", cursor: "pointer",
          backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
        }}
      >
        <MapIcon size={14} strokeWidth={1.5} />
        Architecture
      </button>
      {mode === "map" && <ArchLensBar lens={lens} onLens={(l) => { setLens(l); setArchSelected(null); }} onStory={trace.beats.length ? trace.actions.story : undefined} topology={hasTopology} />}
      {topoMapModel && topo.traces.length > 0 && <TopologyTraceBar traces={topo.traces} trace={traceName} onTrace={setTraceName} index={traceIndex} onIndex={setTraceIndex} />}
      {/* Below the lens bar (its row is the proposal bar's): the Real / Plan / Overlay switch, the legend opening UNDER it. */}
      {mode === "map" && (architecture || planState.plan) && (
        <div data-arch-top-right style={{ position: "absolute", top: "calc(var(--vg-lens-bar-bottom, 120px) + 8px)", right: 16, zIndex: 32, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, pointerEvents: "none" }}>
          {planState.plan && <PlanViewToggle view={planView} onView={setPlanView} revision={planState.plan.revision} unplaced={planMapModel?.planUnplaced ?? null} onSeed={architecture && !architecture.proposal && onArchAction ? () => onArchAction("seed-plan") : undefined} />}
          {architecture && <ArchLegend model={architecture} hiddenTools={base.hiddenTools ?? []} hiddenClusters={base.hiddenClusters ?? []} lens={legendLens(lens)} fold={!!archSelected} coverage={insight?.coverage ?? null} />}
          {!archSelected && !topoMapModel && showsFlows(lens) && <MapFlows flows={flows} active={typeof flowOn === "string" ? flowOn : null} onActive={setFlowOn} />}
          {!archSelected && !topoMapModel && <MapStages roadmap={roadmap} active={flowOn ? null : stageLit} lit={built.lit} onActive={(s) => { setFlowOn(null); setStageLit(s); }} />}
        </div>
      )}
      {mode === "map" && <ArchTraceBar mode={trace.mode} beats={trace.beats} labelOf={labelOf} actions={trace.actions} />}
      {mode === "map" && architecture && (
        <ArchProposalBar model={architecture} state={{ ...(archPropose ?? { busy: false, error: null }), busy: !!archPropose?.busy || groupsTask?.state === "running" }} onAction={onArchAction} classify={lens === "tools"} grid={lens === "resources" ? topo.model?.topology ?? null : null} />
      )}
      {/* 2026-10-08 — the Brief: what the system is for and how, each line lighting its boxes */}
      {mode === "map" && architecture && !topoMapModel && <BriefCard onLight={(boxes) => setFlowOn(boxes ? { nodes: boxes, edges: [] } : null)} />}
      {mode === "map" && proposing && <ArchProposingCard working={proposing} model={architecture} task={groupsTask?.state === "running" ? groupsTask : null} />}
      {mode === "map" && !proposing && built.bar && <ArchBuildingBar bar={built.bar} />}
      {mode === "map" && architecture && (
        <ArchInspector selected={archSelected} model={architecture} ioModel={planMapModel ?? realMap ?? undefined} vocab={vocab} onLight={setFlowOn} onClose={() => { setArchSelected(null); setFlowOn(null); }} onOpenThread={onOpenThread}
          onReach={(id, dir) => trace.actions.reach(id, dir)} onRouteFrom={(id) => { trace.actions.routeFrom(id); setArchSelected(null); }} />
      )}

      {/* M-GF3.2 — describe in flight over an existing canvas (re-describe):
          the placeholder floats centered above the graph, hands-off. */}
      {draftingDescription && (
        <div
          style={{
            position: "absolute", inset: 0, display: "flex", alignItems: "center",
            justifyContent: "center", zIndex: 25, pointerEvents: "none",
          }}
        >
          <DraftingGhostCard description={draftingDescription} />
        </div>
      )}

      {laidOut.pending && <LayoutSpinner size={layoutSize} />}
      {nodes.length === 0 && !laidOut.pending && (
        <div
          data-system-mode-empty
          style={{
            position: "absolute", inset: 0, display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 8, zIndex: 5,
            pointerEvents: "none", color: "var(--text-muted)",
            fontFamily: "var(--font-ui)", fontSize: "var(--fs-12)",
          }}
        >
          {mode === "map"
            ? "No architecture model yet — it is derived once the project's threads are extracted."
            : "No subsystems detected for this project."}
        </div>
      )}

      <ReactFlow
        onMove={(_, viewport) => {
          if (mode === "map") keptView.current = { key: keptKey, vp: viewport };
        }}
        // Remount when the view changes (flowView), and once more when a
        // deferred layout first arrives, so the map is fitted to it.
        key={`${flowView}:${laidOut.value ? "laid" : "none"}`}
        nodes={nodes}
        edges={edges}
        onlyRenderVisibleElements={edges.length > VISIBLE_ONLY_AT}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // The map starts READABLE (fit all, else fit width, else the label
        // floor, from the top-left); every other mode fits everything.
        fitView={mode !== "map"}
        fitViewOptions={{ padding: FIT_PADDING }}
        minZoom={0.1}
        onInit={(inst) => {
          flowRef.current = inst;
          if (mode !== "map" || !base.nodes.length) return;
          if (keptView.current?.key === keptKey) { inst.setViewport(keptView.current.vp); return; }
          const r = wrapRef.current?.getBoundingClientRect();
          if (r) inst.setViewport(readableViewport(layoutBounds(base.nodes), r.width, r.height, MAP_INSET, lens === "birdseye" ? 0.35 : undefined));
        }}
        proOptions={{ hideAttribution: true }}
        panActivationKeyCode={null}
        style={{ background: "var(--bg-canvas)" }}
        nodesDraggable={mode !== "map"}
        nodesConnectable={false}
        elementsSelectable
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onPaneClick={() => setArchSelected(null)}
      >
        {mode === "subsystems" && <MeasuredHeights onHeights={onHeights} padding={FIT_PADDING} />}
        <Background color="var(--border-edge)" gap={24} size={1} />
        <Controls style={{ background: "var(--bg-node)", borderColor: "var(--border-edge)" }} />
      </ReactFlow>
    </div>
  );
}
