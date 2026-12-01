// Payload CHIPS on the map's edges (2026-10-06): the label an edge already
// has (its protocol, ×count) plus what moves along it — the operation
// (write / read / watch, from node_io's edgeOps) and the keys the call spells
// — drawn as chips by ArchEdge, in the box the router reserved for the label.
// What does not fit is "+N", which names what it holds; the full list stays in
// the edge's title and the inspector. Pure.
//
// 2026-10-28: the router reserves room for the CHIPS, not for the protocol
// label they replace. The budget had been the label's own width (floored at
// 80px), so one key read `COMPA…` on an edge labelled `files` and in full on
// one labelled `HTTPS · model API`; the label and the chips were measured at
// two different sizes a character; and a cut chip lost its characters to a
// slice, so no hover could show them. Now the live map asks the router for the
// chip row's width (layoutMap's `chips`, capped at CHIP_ROW_MAX; the router
// narrows a label with no room), the chips fill the width it granted, and a
// chip that must still be cut keeps its whole text: CSS elides it, the title
// carries it.

import type { Edge } from "@xyflow/react";
import type { ArchModelRecord, ArchEdgeRecord } from "../../shared/protocol";
import { edgeOps } from "../../shared/node_io.ts";

/** 11px mono is ~6.6px a character; every estimate here uses 7, the overlap
 *  audit having caught labels touching at the tighter figure. */
const CHAR_W = 7;
/** The edge label chip, sized with margin: it adds 6px padding a side and
 *  ~21px of height. */
export const labelBox = (text: string) => ({ w: text ? Math.ceil(text.length * CHAR_W + 16) : 0, h: 24 });
/** `text` cut to fit `w` pixels of labelBox, with an ellipsis. */
export function fitLabel(text: string, w: number): string {
  const n = Math.floor((w - 16) / CHAR_W);
  return text.length <= n ? text : text.slice(0, Math.max(1, n - 1)) + "…";
}
/** The widest chip row an edge asks the router for, as a card's chip rows are capped. */
export const CHIP_ROW_MAX = 240;
/** The row's own horizontal padding (ArchEdge's EdgeChips). */
const ROW_PAD = 8;

export interface EdgeChip {
  kind: "proto" | "op" | "key" | "more";
  text: string;
  /** a chip CSS elides to this many pixels; its text is whole */
  max?: number;
  /** what a "+N" chip holds */
  rest?: string[];
}
const width = (c: EdgeChip) => Math.ceil(c.text.length * CHAR_W) + (c.kind === "proto" ? 4 : 14);

/** What an edge shows as chips, before they are fitted; null when its plain
 *  label says it all. */
export function wantedChips(e: ArchEdgeRecord, model: ArchModelRecord, label: string): EdgeChip[] | null {
  const to = model.nodes.find((n) => n.id === e.to);
  const ops = edgeOps(e, to).filter((o) => o !== "hop" && o !== "call" && o !== "enforces");
  const keys = [...new Set((e.payloads ?? []).flatMap((p) => (p.side === "caller" || p.side === "callee" ? p.keys ?? [] : [])))];
  // Only keys the CODE spells: a planned boundary's label already says "· N
  // keys · 1 rule" with the keys on hover (arch_plan's planEdgeLabel).
  if (!ops.length && !keys.length) return null;
  // What moves first (the operation, then the keys); the protocol only when
  // it is short and the lens's label is not itself a payload summary.
  const proto = label.replace(/^(write|read|watch)( · )?/, "").trim();
  const showProto = proto && proto.length <= 14 && !/[{]|shape|keys/.test(proto);
  return [
    ...ops.map((o) => ({ kind: "op" as const, text: o })),
    ...keys.map((k) => ({ kind: "key" as const, text: k })),
    ...(showProto ? [{ kind: "proto" as const, text: proto }] : []),
  ];
}

/** The pixels a whole chip row wants: what the router is asked to keep free. */
export function chipRowWidth(chips: EdgeChip[] | null): number {
  if (!chips?.length) return 0;
  return Math.min(CHIP_ROW_MAX, chips.reduce((s, c, i) => s + width(c) + (i ? 4 : 0), 0) + ROW_PAD);
}

/** The chips one edge shows in `w` pixels. */
export function chipsFor(e: ArchEdgeRecord, model: ArchModelRecord, label: string, w: number): EdgeChip[] | null {
  const want = wantedChips(e, model, label);
  if (!want) return null;
  const out: EdgeChip[] = [];
  let used = 0;
  for (let i = 0; i < want.length; i++) {
    const c = want[i];
    const rest = want.length - i - 1;
    const more = rest ? width({ kind: "more", text: `+${rest}` }) + 4 : 0;
    const room = w - used - (out.length ? 4 : 0) - more;
    if (width(c) <= room) { out.push(c); used += (out.length > 1 ? 4 : 0) + width(c); continue; }
    // the first chip always shows, elided to fit with its text whole; later ones become "+N"
    if (!out.length && room > 30) { out.push({ ...c, max: room }); used = room; continue; }
    out.push({ kind: "more", text: `+${want.length - i}`, rest: want.slice(i).map((x) => x.text) });
    break;
  }
  return out;
}

/** Put chips on every laid-out edge that carries an operation or keys. A
 *  refused ATTEMPT (attempts.ts) is drawn red and dashed whatever its label. */
export function chipEdges(edges: Edge[], model: ArchModelRecord): Edge[] {
  return edges.map((e0) => {
    const data = e0.data as { edge?: ArchEdgeRecord; labelW?: number; fullLabel?: string } | undefined;
    const rec = data?.edge;
    const e = rec?.protocol === "attempt" ? { ...e0, style: { ...e0.style, stroke: "var(--accent-error)", strokeDasharray: "4 4" }, data: { ...e0.data, attempt: true } } : e0;
    if (!rec || e.label === undefined) return e;
    // the label as the lens wrote it, not as the router cut it: a cut label
    // ("sh…" for "shape not spelled here") had become a protocol chip
    const label = data?.fullLabel ?? String(e.label ?? "");
    // exactly the room the router granted (its labelW): no wider, or a chip
    // would sit on a card or another label
    const chips = chipsFor(rec, model, label, data?.labelW ?? labelBox(label).w);
    return chips ? { ...e, data: { ...e.data, chips } } : e;
  });
}
