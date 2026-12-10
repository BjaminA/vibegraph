// The map as `vibegraph_architecture` hands it to a model (2026-12-09, a
// field review: "316K characters, and no planned line in it"). Two options:
//
//   compact  the boxes (id, label, kind, role), the groups, and each edge's
//            ends, kind, protocol, count and channels in words: no refs, no
//            payloads, no thread lists. The question "which hops are
//            encrypted, checked, planned" answered in a few KB.
//   plan     the open plan on the map (plan_map_md.ts planOnMap): planned
//            boxes and planned lines, `status: planned`, beside the code's.

import type { ArchModelRecord } from "../shared/protocol";
import { channelLines } from "../shared/edge_grammar.ts";
import { loadPlan } from "./plan_store.ts";
import { reconcilePlan } from "./plan_reconcile.ts";
import { planOnMap } from "./plan_map_md.ts";

export interface CompactArch {
  version: "1";
  nodes: Array<{ id: string; label: string; kind: string; role?: string; source?: string; planned?: string }>;
  groups: Array<{ id: string; kind: string; label: string; wraps: string[]; source?: string }>;
  edges: Array<{ from: string; to: string; kind: string; protocol: string; count: number; source?: string; destination?: string; channels?: string[] }>;
  notes: string[];
}

/** The map without refs, payloads or thread lists: each edge's channels in words. */
export function compactArch(m: ArchModelRecord): CompactArch {
  return {
    version: "1",
    nodes: m.nodes.map((n) => ({ id: n.id, label: n.label, kind: n.kind, ...(n.role ? { role: n.role } : {}), ...(n.source && n.source !== "derived" ? { source: n.source } : {}), ...(n.plannedAs ? { planned: `${n.plannedAs.id} (${n.plannedAs.verdict})` } : {}) })),
    groups: (m.groups ?? []).map((g) => ({ id: g.id, kind: g.kind, label: g.label, wraps: g.wraps, ...(g.source !== "stated" ? { source: g.source } : {}) })),
    edges: m.edges.map((e) => ({
      from: e.from, to: e.to, kind: e.kind, protocol: e.protocol, count: e.count,
      ...(e.source && e.source !== "derived" ? { source: e.source } : {}),
      ...(e.destination ? { destination: e.destination } : {}),
      ...(e.channels ? { channels: channelLines(e.channels) } : {}),
    })),
    notes: m.notes ?? [],
  };
}

/** The map with the open plan on it, or the map alone (and why) when there is none. */
export function withPlanOverlay(root: string, model: ArchModelRecord, env: { files: unknown; entryPoints: unknown }, stack: unknown): { model: ArchModelRecord; note: string } {
  let plan;
  try { plan = loadPlan(root); } catch { plan = null; }
  if (!plan) return { model, note: "no plan: .vibegraph/plan.json does not exist" };
  if (plan.closed) return { model, note: "the plan is closed: its overlay is not drawn" };
  let rec = null;
  try { rec = reconcilePlan(plan, env as never, stack as never, root); } catch { rec = null; }
  const on = planOnMap(model, plan, rec);
  return on ? { model: on.model, note: `the plan (revision ${plan.revision}) on the map: planned boxes and lines carry source "planned" and status planned` } : { model, note: "the plan has nothing to draw" };
}
