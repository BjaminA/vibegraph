// Room for a planned edge's label (2026-12-07, plan feedback 3, re-checked on
// a real plan). The packer spaces columns for the code's short labels
// ("SQL", "exec"); a plan's protocols are prose ("HTTPS (Wave web client)
// · 3 keys"), so the router had to cut them to "HTTPS (Vol…" and the keys
// were lost. After packing, each gap a planned edge crosses is widened to fit
// its whole label (up to MAX_GAP): the x axis is stretched at that gap, so
// every card to its right moves over and a group box spanning it widens. Only
// planned edges ask, so the real map and the exported artifacts are unchanged.

import type { ArchEdgeRecord } from "../../shared/protocol.ts";
import type { PackOutput } from "./arch_pack.ts";

/** The widest a gap grows for a label; a longer label is still cut there. */
export const MAX_GAP = 400;
/** Room either side of a label inside its gap. */
const PAD = 40;

/** `labelW(e)`: the label's width (labelBox). Returns the packing, stretched. */
export function widenPlanGaps(packed: PackOutput, edges: ArchEdgeRecord[], cardW: number, labelW: (e: ArchEdgeRecord) => number): PackOutput {
  const planned = edges.filter((e) => e.source === "planned");
  if (!planned.length) return packed;
  // each column's left edge, and where the gap after it starts
  const left = new Map<number, number>();
  for (const [id, p] of packed.pos) {
    const c = packed.col.get(id);
    if (c === undefined) continue;
    left.set(c, Math.min(left.get(c) ?? Infinity, p.x));
  }
  const cols = [...left.keys()].sort((a, b) => a - b);
  if (cols.length < 2) return packed;
  const gapAfter = new Map<number, { start: number; width: number }>();
  for (let i = 0; i + 1 < cols.length; i++) {
    const start = left.get(cols[i])! + cardW;
    gapAfter.set(cols[i], { start, width: left.get(cols[i + 1])! - start });
  }
  // what each gap must hold: an edge's label sits in one of the gaps it
  // crosses, so its widest gap is widened (the first, on a tie)
  const need = new Map<number, number>();
  for (const e of planned) {
    const a = packed.col.get(e.from), b = packed.col.get(e.to);
    if (a === undefined || b === undefined || a === b) continue;
    const want = Math.min(MAX_GAP, labelW(e) + PAD);
    const crossed = cols.filter((c) => c >= Math.min(a, b) && c < Math.max(a, b) && gapAfter.has(c));
    if (!crossed.length) continue;
    const best = crossed.reduce((x, y) => (gapAfter.get(y)!.width > gapAfter.get(x)!.width ? y : x));
    need.set(best, Math.max(need.get(best) ?? 0, want));
  }
  const extra = [...gapAfter].map(([c, g]) => ({ mid: g.start + g.width / 2, by: Math.max(0, (need.get(c) ?? 0) - g.width) })).filter((x) => x.by > 0);
  if (!extra.length) return packed;
  // a point moves by the room added at every gap whose middle is left of it:
  // a card past the gap moves, and so does a group box's edge that sits a
  // little outside its cards on that side; one on the near side stays
  const shift = (x: number) => extra.reduce((s, g) => s + (g.mid < x ? g.by : 0), 0);
  const pos = new Map([...packed.pos].map(([id, p]) => [id, { x: p.x + shift(p.x), y: p.y }]));
  const boxes = new Map([...packed.boxes].map(([id, b]) => [id, { ...b, x0: b.x0 + shift(b.x0), x1: b.x1 + shift(b.x1) }]));
  return { pos, col: packed.col, boxes };
}
