// The architecture being built, on the laid-out map (arch_building.ts). The
// marks go onto the cards and edges AFTER layout: a run's events arrive many
// times a second, and a mark in the model would re-lay the whole map each time.
// A box folded at this height (a tool in its category's box, a planned item in
// Bird's-eye's "not built" chip) marks the box that holds it.
//
// 2026-10-27: a roadmap STAGE can be lit the same way (MapStages.tsx, "View on
// map", the `stage:<id>` target): its boxes and edges lit, the rest dimmed,
// placed by the same function the building marks use.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Node, Edge } from "@xyflow/react";
import type { ArchModelRecord, ArchNodeRecord, ArchEdgeRecord, BuildPlan } from "../../shared/protocol";
import type { Plan, PlanReconcile } from "../../shared/plan_types";
import { useHookedRun } from "../hooked/runStore";
import { useLiveSessions } from "./liveSessionsStore";
import { buildingNow, buildingMarks, arrivals, arrivalSig, stageSource, type BuildingMarks } from "./arch_building";
import { PLAN_ID, type PlanView } from "./arch_plan";
import { NOT_BUILT } from "./arch_levels";

/** how long an arrival is marked: the length of its one beat (motion.css vg-arch-arrive) */
export const ARRIVE_MS = 1600;
const NONE: ReadonlySet<string> = new Set();

export interface BuildingBar { by: string[]; boxes: number; edges: number; offMap: string[] }
export interface LitStage { stage: string; boxes: number; edges: number; unplaced: string[] }

/** Marks in model ids → the drawn box and edge ids that stand for them. */
function onDrawn(marks: BuildingMarks, nodes: Node[], edges: Edge[]): { boxes: Map<string, string>; lines: Map<string, string> } {
  const ids = new Set(nodes.map((n) => n.id));
  const toBox = (id: string): string | null => {
    if (ids.has(id)) return id;
    const holder = nodes.find((n) => ((n.data as { node?: ArchNodeRecord })?.node?.members ?? []).includes(id));
    if (holder) return holder.id;
    return id.startsWith(PLAN_ID) && ids.has(NOT_BUILT) ? NOT_BUILT : null;
  };
  const boxes = new Map<string, string>();
  for (const [id, by] of marks.boxes) { const b = toBox(id); if (b) boxes.set(b, boxes.has(b) && boxes.get(b) !== by ? `${boxes.get(b)}; ${by}` : by); }
  const edgeIds = new Set(edges.map((e) => e.id));
  const lines = new Map<string, string>();
  for (const [id, by] of marks.edges) {
    const e = edgeIds.has(id) ? id : edges.find((x) => ((x.data as { edge?: ArchEdgeRecord })?.edge?.members ?? []).includes(id))?.id;
    if (e) lines.set(e, by);
  }
  return { boxes, lines };
}

export function useArchBuilding(o: {
  on: boolean; roadmap: Pick<BuildPlan, "items"> | null; plan: Plan | null; reconcile: PlanReconcile | null;
  real: ArchModelRecord | null; planView: PlanView; viewKey: string; nodes: Node[]; edges: Edge[];
  /** the roadmap stage to light, or none */
  stage?: string | null;
  /** data every card carries (SystemView's callbacks) */
  extra?: Record<string, unknown>;
}): { nodes: Node[]; edges: Edge[]; bar: BuildingBar | null; lit: LitStage | null } {
  const { run } = useHookedRun();
  // sessions seen through their hooks; the Agent Manager's own run is already a source
  const live = useLiveSessions();
  const sources = o.on ? buildingNow(o.roadmap, run, live.filter((s) => s.session !== run?.sessionId)) : [];
  // keyed on what is built, not on the run object, which changes with every event
  const key = JSON.stringify(sources);
  const marks = useMemo(() => buildingMarks(JSON.parse(key), o.plan, o.reconcile, o.real, o.planView), [key, o.plan, o.reconcile, o.real, o.planView]);
  const stageSrc = o.on && o.stage ? stageSource(o.roadmap, o.stage) : null;
  const stageKey = JSON.stringify(stageSrc);
  const stageMarks = useMemo(() => (stageSrc ? buildingMarks([stageSrc], o.plan, o.reconcile, o.real, o.planView) : null), [stageKey, o.plan, o.reconcile, o.real, o.planView]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── arrivals: what a re-derive added to the same map ──
  const prev = useRef<{ key: string; sigs: Map<string, string> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [arrived, setArrived] = useState<ReadonlySet<string>>(NONE);
  useEffect(() => {
    const sigs = new Map(o.nodes.filter((n) => n.type === "archNode").map((n) => [n.id, arrivalSig((n.data as { node: ArchNodeRecord }).node)]));
    if (!o.on || !sigs.size) { if (!o.on) prev.current = null; return; } // an empty layout in flight keeps the last map
    const p = prev.current;
    prev.current = { key: o.viewKey, sigs };
    if (!p || p.key !== o.viewKey) return;
    const a = arrivals(p.sigs, sigs);
    if (!a.size) return;
    setArrived(a);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; setArrived(NONE); }, ARRIVE_MS);
  }, [o.nodes, o.viewKey, o.on]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return useMemo(() => {
    const plain = (n: Node) => (o.extra ? { ...n, data: { ...n.data, ...o.extra } } : n);
    if (!o.on || (!sources.length && !arrived.size && !stageMarks)) return { nodes: o.extra ? o.nodes.map(plain) : o.nodes, edges: o.edges, bar: null, lit: null };
    const { boxes, lines } = onDrawn(marks, o.nodes, o.edges);
    const shown = stageMarks ? onDrawn(stageMarks, o.nodes, o.edges) : null;
    const nodes = o.nodes.map((n) => {
      const light = shown && n.type === "archNode" ? { lit: shown.boxes.has(n.id), dim: !shown.boxes.has(n.id) } : {};
      return { ...n, data: { ...n.data, ...o.extra, ...light, ...(boxes.has(n.id) ? { building: boxes.get(n.id) } : {}), ...(arrived.has(n.id) ? { arrived: true } : {}) } };
    });
    const edges = o.edges.map((e) => {
      const b = lines.get(e.id);
      const lit = shown ? shown.lines.has(e.id) || (shown.boxes.has(e.source) && shown.boxes.has(e.target)) : null;
      if (!b && lit === null) return e;
      return {
        ...e,
        data: { ...e.data, ...(b ? { building: b } : {}), ...(lit === false ? { dim: true } : {}) },
        ...(lit === null ? {} : { style: { ...e.style, ...(lit ? { opacity: 1, strokeWidth: 2.5 } : { opacity: 0.15 }) } }),
      };
    });
    const bar = sources.length ? { by: sources.map((s) => s.by), boxes: boxes.size, edges: lines.size, offMap: marks.offMap } : null;
    const lit = shown && o.stage ? { stage: o.stage, boxes: shown.boxes.size, edges: shown.lines.size, unplaced: stageMarks!.unplaced } : null;
    return { nodes, edges, bar, lit };
    // the extras by value: the caller builds that object afresh on every render
  }, [o.on, key, marks, stageMarks, arrived, o.nodes, o.edges, o.stage, ...Object.values(o.extra ?? {})]); // eslint-disable-line react-hooks/exhaustive-deps
}
