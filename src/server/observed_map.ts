// E6 (PLAN-M-EXPLAIN.md, 2026-12-08): an observation on the map. A planned
// line someone has seen working (a current observation `about` the edge id or
// its plan boundary) is drawn OBSERVED, dotted: running, but not in the code.
// A built line keeps its status; the observation is listed beside it on the
// page, never folded into what the code says. An OLD observation changes
// nothing (observed_store.ts currentAbout).
import type { ArchModelRecord } from "../shared/protocol";
import { currentAbout, observationLine, type ObservedFile } from "./observed_store.ts";

export function withObserved<M extends ArchModelRecord>(model: M, file: ObservedFile | null, now: Date = new Date()): M {
  if (!file?.observations.length) return model;
  const cur = currentAbout(file, now);
  if (!cur.size) return model;
  const edges = model.edges.map((e) => {
    const o = cur.get(e.id) ?? (e.planBoundary ? cur.get(e.planBoundary) ?? cur.get(`plan:${e.planBoundary}`) : undefined);
    if (!o || !e.channels || e.channels.status.value !== "planned") return e;
    return { ...e, channels: { ...e.channels, status: { value: "observed" as const, kind: "OBSERVED" as const, evidence: `planned, and seen running: ${observationLine(o, now)}` } } };
  });
  return { ...model, edges };
}
