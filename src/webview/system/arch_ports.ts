// Ports, lanes and the placement choice for the architecture map (2026-12-17),
// out of archLayout.ts. Pure: the card's own height and width come in as
// arguments, so this module imports nothing from the layout.
//
//   portBand       where ports may sit on a card's side
//   portHeights    how tall a card must be for its busiest side's ports
//   leastCrossing  of the packings nearly as legible as the best, the one
//                  whose routed lines cross least
//   cardBoxes      the router's boxes for a placement

import type { ArchModelRecord, ArchNodeRecord, ArchEdgeRecord } from "../../shared/protocol.ts";
import { routeMap, type RouteBox } from "./arch_route.ts";
import type { PackOutput } from "./arch_pack.ts";
import { countCrossings } from "./arch_tracks.ts";

/** Ports sit on the icon row (anchor); several spread along the card's whole
 *  side (2026-12-17: a 38px band put ten ports 2px apart). */
export const portBand = (b: RouteBox) => ({ top: 8, bottom: Math.max(46, b.h - 8), anchor: 27 });
/** Parallel lines in a lane gap keep at least this far apart: a gap too narrow
 *  for its tracks is widened and the columns right of it move (arch_route.ts). */
export const LANE_PITCH = 12;
/** Ports on one side of a card keep at least this far apart. */
export const PORT_PITCH = 9;
/** Port-height rounds at most: heights only grow, so this bounds a rare
 *  packing that keeps moving a card's ports between its sides. */
export const MAX_HEIGHT_ROUNDS = 4;

/** The router's boxes: every placed card at the height it is drawn. */
export function cardBoxes(model: Pick<ArchModelRecord, "nodes">, pos: Map<string, { x: number; y: number }>, colOf: Map<string, number>,
  heightOf: (n: ArchNodeRecord) => number, cardW: number): RouteBox[] {
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  return [...pos].map(([id, p]) => ({ id, x: p.x, y: p.y, w: cardW, h: heightOf(byId.get(id)!), col: colOf.get(id) ?? 0 }));
}

/** Of the packings nearly as legible as the best (their fitting zoom within
 *  15%), the one whose routed lines cross least: the packer places by
 *  distance, which does not see how lines run. */
export function leastCrossing(cands: { out: PackOutput; zoom: number }[], edges: ArchEdgeRecord[], nodeById: Map<string, ArchNodeRecord>,
  heightOf: (n: ArchNodeRecord) => number, widen: (p: PackOutput) => PackOutput, cardW: number): PackOutput | null {
  let best: { out: PackOutput; n: number } | null = null;
  for (const c of cands.filter((x) => x.zoom >= cands[0].zoom * 0.85)) {
    const out = widen(c.out);
    const boxes = cardBoxes({ nodes: [...nodeById.values()] }, out.pos, out.col, heightOf, cardW);
    const { routes } = routeMap(boxes, edges.map((e) => ({ id: e.id, from: e.from, to: e.to, labelW: 0, labelH: 0 })),
      { spreadPorts: true, portBand, gapAfterLast: 160, widen: LANE_PITCH, labels: false });
    const n = countCrossings([...routes.values()].map((r) => r.points));
    if (!best || n < best.n) best = { out, n };
  }
  return best?.out ?? null;
}

/** The height a card needs for its busiest side's ports at PORT_PITCH, where
 *  that is more than it has (the router's sides: toward the other column, the
 *  right side for an edge within one column). */
export function portHeights(nodes: ArchNodeRecord[], edges: ArchEdgeRecord[], col: Map<string, number>,
  baseHeight: (n: ArchNodeRecord) => number): Map<string, number> {
  const ids = new Set(nodes.map((n) => n.id));
  const load = new Map<string, number>();
  const add = (k: string) => load.set(k, (load.get(k) ?? 0) + 1);
  for (const e of edges) {
    if (e.from === e.to || !ids.has(e.from) || !ids.has(e.to)) continue;
    const a = col.get(e.from) ?? 0, b = col.get(e.to) ?? 0;
    add(`${e.from}|${a > b ? "L" : "R"}`);
    add(`${e.to}|${a < b ? "L" : "R"}`);
  }
  const out = new Map<string, number>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const [k, count] of load) {
    const id = k.slice(0, k.lastIndexOf("|"));
    const need = 16 + (count - 1) * PORT_PITCH;
    if (need > baseHeight(byId.get(id)!) && need > (out.get(id) ?? 0)) out.set(id, need);
  }
  return out;
}
