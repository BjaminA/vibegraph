// The architecture map's visual filters (2026-12-17). Three controls, all
// about seeing lines and cards apart on a busy map, none about what is true:
//
//   SHOW    which classes of line are drawn (edgeClass.ts). A hidden class is
//           dropped from the drawing and the routing, so the lines left spread
//           into the room; cards keep the places every line gave them.
//   LABELS  all, only on the focused card's lines, or none.
//   FOCUS   hovering a card (or selecting one) lights its lines and the cards
//           at their other ends, and fades everything else.
//
// The settings are remembered in localStorage and checked when read back:
// a stored value is input like any other.

import { useCallback, useRef, useState } from "react";
import type { Node, Edge, NodeChange } from "@xyflow/react";
import { EDGE_CLASSES, NO_HIDE, type EdgeClass, type EdgeHide } from "./edgeClass.ts";

export type LabelMode = "all" | "focus" | "none";
export interface MapFilters { hide: EdgeHide; labels: LabelMode; focus: boolean }
export const DEFAULT_FILTERS: MapFilters = { hide: NO_HIDE, labels: "all", focus: true };
const KEY = "vg-arch-filters";

export function sanitiseFilters(raw: unknown): MapFilters {
  if (!raw || typeof raw !== "object") return DEFAULT_FILTERS;
  const r = raw as Record<string, unknown>;
  const h = (r.hide && typeof r.hide === "object" ? r.hide : {}) as Record<string, unknown>;
  const classes = Array.isArray(h.classes) ? h.classes.filter((c): c is EdgeClass => (EDGE_CLASSES as readonly unknown[]).includes(c)) : [];
  return {
    hide: { classes: [...new Set(classes)], unsure: h.unsure === true },
    labels: r.labels === "focus" || r.labels === "none" ? r.labels : "all",
    focus: r.focus !== false,
  };
}

function load(): MapFilters {
  try { return sanitiseFilters(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return DEFAULT_FILTERS; }
}

export function useMapFilters() {
  const [filters, setState] = useState<MapFilters>(load);
  const setFilters = useCallback((next: MapFilters) => {
    setState(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);
  const [hover, setHover] = useState<string | null>(null);
  const onNodeEnter = useCallback((_: unknown, n: Node) => { if (n.type === "archNode") setHover(n.id); }, []);
  const onNodeLeave = useCallback(() => setHover(null), []);
  // The size react-flow measured for each card. A card whose node object
  // changes (a focus, a trace) arrives with no `measured`, and xyflow 12 then
  // hides it until it is measured again: under the mouse, that hiding is a
  // mouseleave, the focus moves back, the card returns, and it flickers.
  const sizes = useRef(new Map<string, { width: number; height: number }>()).current;
  const onNodesChange = useCallback((changes: NodeChange[]) => {
    for (const c of changes) if (c.type === "dimensions" && c.dimensions) sizes.set(c.id, c.dimensions);
  }, [sizes]);
  return { filters, setFilters, hover, onNodeEnter, onNodeLeave, sizes, onNodesChange };
}

/** Each card with the size react-flow last measured for it, so a changed
 *  node object is drawn at once instead of being hidden to be measured. */
export function keepMeasured(nodes: Node[], sizes: ReadonlyMap<string, { width: number; height: number }>): Node[] {
  return nodes.map((n) => (n.measured || !sizes.has(n.id) ? n : { ...n, measured: sizes.get(n.id) }));
}

/** The drawn map with the focus and label settings applied. A trace, a lit
 *  flow or a lit stage already dims what it leaves out: focus then stands
 *  aside (two highlights at once say neither), and only the labels apply. */
export function applyFocus(nodes: Node[], edges: Edge[], f: MapFilters, focusId: string | null): { nodes: Node[]; edges: Edge[] } {
  const busy = edges.some((e) => (e.data as { dim?: boolean } | undefined)?.dim) || nodes.some((n) => (n.data as { dim?: boolean } | undefined)?.dim);
  const id = f.focus && !busy && focusId && nodes.some((n) => n.id === focusId) ? focusId : null;
  if (!id && f.labels === "all") return { nodes, edges };
  const near = new Set<string>(id ? [id] : []);
  if (id) for (const e of edges) if (e.source === id || e.target === id) { near.add(e.source); near.add(e.target); }
  const lit = (e: Edge) => (id ? e.source === id || e.target === id : !!(e.data as { lit?: boolean } | undefined)?.lit);
  return {
    nodes: id ? nodes.map((n) => (n.type === "archNode" && !near.has(n.id) ? { ...n, data: { ...n.data, dim: true } } : n)) : nodes,
    edges: edges.map((e) => {
      const on = lit(e);
      const label = f.labels === "none" || (f.labels === "focus" && !on) ? undefined : e.label;
      if (!id) return label === e.label ? e : { ...e, label };
      return { ...e, label, zIndex: on ? 2 : e.zIndex, data: { ...e.data, ...(on ? { lit: true } : { dim: true }) } };
    }),
  };
}
