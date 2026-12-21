// What kind of line an architecture-map edge is, for the map's filters
// (2026-12-17, MapFilterBar.tsx). One class per edge, from the same verbs the
// box's In / Out rows and the edge chips use (node_io.edgeOps), so a filter
// never disagrees with what the card says:
//
//   hop    — a process runs or calls another process (http, command, tool)
//   write  — data goes into a store, a file or a service
//   read   — data comes out of one (read, watch)
//   call   — any other call into a tool (a request, an API call)
//
// UNSURE is a second, independent fact: the edge is ambiguous, presence-only
// or of unknown protocol (drawn faint already). Hiding unsure lines hides them
// whatever their class.

import type { ArchEdgeRecord, ArchModelRecord, ArchNodeRecord } from "../../shared/protocol.ts";
import { edgeOps } from "../../shared/node_io.ts";

export const EDGE_CLASSES = ["hop", "write", "read", "call"] as const;
export type EdgeClass = (typeof EDGE_CLASSES)[number];
export const EDGE_CLASS_LABEL: Record<EdgeClass | "unsure", string> = {
  hop: "process hops", write: "writes", read: "reads", call: "calls", unsure: "uncertain",
};
/** The same, short enough for the filter bar to sit on one row of a laptop canvas. */
export const EDGE_CLASS_SHORT: Record<EdgeClass | "unsure", string> = {
  hop: "hops", write: "writes", read: "reads", call: "calls", unsure: "unsure",
};

export function edgeClassOf(e: ArchEdgeRecord, to?: ArchNodeRecord): EdgeClass {
  const ops = edgeOps(e, to);
  if (ops.includes("hop")) return "hop";
  if (ops.includes("write")) return "write";
  if (ops.includes("read") || ops.includes("watch")) return "read";
  return "call";
}

export const edgeUnsure = (e: ArchEdgeRecord) => e.confidence === "ambiguous" || !!e.protocolPresence || e.protocol === "unknown";

/** What the filter hides: classes, and whether uncertain lines go too. */
export interface EdgeHide { classes: EdgeClass[]; unsure: boolean }
export const NO_HIDE: EdgeHide = { classes: [], unsure: false };
export const hidesAny = (h: EdgeHide) => h.classes.length > 0 || h.unsure;

/** The edges a filter keeps, as a predicate over the model's edges. */
export function edgeFilterFor(model: Pick<ArchModelRecord, "nodes">, hide: EdgeHide): ((e: ArchEdgeRecord) => boolean) | undefined {
  if (!hidesAny(hide)) return undefined;
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  const off = new Set(hide.classes);
  return (e) => !(hide.unsure && edgeUnsure(e)) && !off.has(edgeClassOf(e, byId.get(e.to)));
}

/** How many of these edges fall in each class, and how many are uncertain. */
export function classCounts(edges: ArchEdgeRecord[], nodes: ArchNodeRecord[]): Record<EdgeClass | "unsure", number> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out: Record<EdgeClass | "unsure", number> = { hop: 0, write: 0, read: 0, call: 0, unsure: 0 };
  for (const e of edges) {
    out[edgeClassOf(e, byId.get(e.to))]++;
    if (edgeUnsure(e)) out.unsure++;
  }
  return out;
}
