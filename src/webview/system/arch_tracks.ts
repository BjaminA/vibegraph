// Track assignment for the architecture map's orthogonal routes (2026-12-17).
// The router (arch_route.ts) decides WHICH lane gaps and channels an edge
// uses; this module decides WHERE inside them, so parallel lines keep apart.
//
// Before this, every lane in a gap took its own x slot, squeezed to fit the
// gap (FieldMap's busiest gap drew its lines 3.9px apart), and the lines that
// cross a column stacked 10px apart and then WRAPPED (`n * 10 % span`), so a
// third line in a 16px slot was drawn on top of the first. Here:
//
//   LANES (vertical runs in one gap) are ordered to cross as little as they
//   can (each lane's stubs know which side of the gap they leave by), then
//   packed into TRACKS: two lanes whose vertical spans never meet may share an
//   x, so a gap needs as many tracks as its deepest overlap, not one per edge.
//   Order is kept between lanes that do meet, so packing adds no crossing.
//
//   CHANNELS (horizontal runs across columns) take a y on a grid inside the
//   free space between cards, never nearer than one pitch to another channel
//   that covers the same gaps; a slot that is full sends the next line to the
//   next nearest free row, above or below the cards if need be.
//
// Pure and deterministic.

export type Side = "L" | "R";
/** A vertical run in a gap: enters at `yin` from side `inSide`, leaves at `yout` by `outSide`. */
export interface Lane { key: number; yin: number; yout: number; inSide: Side; outSide: Side }

const spanOf = (l: Lane): [number, number] => [Math.min(l.yin, l.yout), Math.max(l.yin, l.yout)];
const inside = (lo: number, hi: number, y: number) => y > lo + 0.5 && y < hi - 0.5;

/** Crossings when lane `a` sits LEFT of lane `b`: b's stubs that run to the
 *  gap's left edge pass a's x, and a's stubs that run right pass b's. */
export function laneCost(a: Lane, b: Lane): number {
  const [alo, ahi] = spanOf(a), [blo, bhi] = spanOf(b);
  let c = 0;
  if (b.inSide === "L" && inside(alo, ahi, b.yin)) c++;
  if (b.outSide === "L" && inside(alo, ahi, b.yout)) c++;
  if (a.inSide === "R" && inside(blo, bhi, a.yin)) c++;
  if (a.outSide === "R" && inside(blo, bhi, a.yout)) c++;
  // a's stubs to the right edge and b's to the left edge share the stretch
  // between the two lanes: at nearly one height they read as one line
  const aR = [a.inSide === "R" ? a.yin : null, a.outSide === "R" ? a.yout : null];
  const bL = [b.inSide === "L" ? b.yin : null, b.outSide === "L" ? b.yout : null];
  for (const ya of aR) for (const yb of bL) if (ya !== null && yb !== null && Math.abs(ya - yb) < NEAR) c += 2;
  return c;
}
/** Stubs closer than this, along a shared stretch, read as one line. */
const NEAR = 6;

/** Lanes left to right: each inserted where it adds the fewest crossings,
 *  then neighbours swapped while a swap removes one. */
export function orderLanes(lanes: Lane[]): Lane[] {
  const init = [...lanes].sort((a, b) => spanOf(a)[0] - spanOf(b)[0] || a.key - b.key);
  const out: Lane[] = [];
  for (const l of init) {
    const asLeft = out.map((k) => laneCost(k, l));   // k left of l
    const asRight = out.map((k) => laneCost(l, k));  // k right of l
    let left = 0, right = asRight.reduce((s, x) => s + x, 0);
    let best = 0, bestC = Infinity;
    for (let p = 0; p <= out.length; p++) {
      // ties go right: the top-first order is kept where nothing is gained
      if (left + right <= bestC) { bestC = left + right; best = p; }
      if (p < out.length) { left += asLeft[p]; right -= asRight[p]; }
    }
    out.splice(best, 0, l);
  }
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < out.length - 1; i++) {
      if (laneCost(out[i + 1], out[i]) < laneCost(out[i], out[i + 1])) { [out[i], out[i + 1]] = [out[i + 1], out[i]]; moved = true; }
    }
    if (!moved) break;
  }
  return out;
}

/** Tracks for ordered lanes: a lane takes the track right of every earlier
 *  lane whose span comes within `margin` of its own; others may share. */
export function packTracks(ordered: Lane[], margin = 8): { track: Map<number, number>; count: number } {
  const placed: { lo: number; hi: number; t: number }[] = [];
  const track = new Map<number, number>();
  let count = 0;
  for (const l of ordered) {
    const [lo, hi] = spanOf(l);
    let t = 0;
    for (const p of placed) if (lo - margin < p.hi && p.lo < hi + margin) t = Math.max(t, p.t + 1);
    placed.push({ lo, hi, t });
    track.set(l.key, t);
    count = Math.max(count, t + 1);
  }
  return { track, count };
}

/** A horizontal run across gaps g0..g1 that wants to sit near `want`, in one
 *  of the free intervals (the first may start at -Infinity, the last end at +Infinity). */
export interface ChannelReq { key: number; g0: number; g1: number; want: number; free: [number, number][] }
/** `near`: how close another line may come (default: the pitch); a port stub asks only not to be drawn over. */
export interface ChannelAt { g0: number; g1: number; y: number; near?: number }

/** A y per channel: on a `pitch` grid inside its free intervals, at least
 *  `pitch` from every channel already placed over an overlapping gap range
 *  (`reserved` are runs placed before, at fixed ys). Widest runs first. */
export function assignChannels(reqs: ChannelReq[], reserved: ChannelAt[], pitch = 10, pad = 8): Map<number, number> {
  const out = new Map<number, number>();
  const taken: ChannelAt[] = [...reserved];
  const clash = (g0: number, g1: number, y: number) => taken.some((c) => c.g0 <= g1 && g0 <= c.g1 && Math.abs(c.y - y) < (c.near ?? pitch) - 0.5);
  const order = [...reqs].sort((a, b) => (b.g1 - b.g0) - (a.g1 - a.g0) || a.want - b.want || a.key - b.key);
  for (const r of order) {
    let best: number | null = null, bestD = Infinity;
    const consider = (y: number) => {
      const d = Math.abs(y - r.want);
      if (d < bestD - 1e-6 && !clash(r.g0, r.g1, y)) { bestD = d; best = y; }
    };
    for (const [f0, f1] of r.free) {
      if (!isFinite(f0) && !isFinite(f1)) { for (let k = -60; k <= 60; k++) consider(r.want + k * pitch); continue; }
      if (!isFinite(f0)) { for (let k = 0; k < 120; k++) consider(f1 - 2 * pad - k * pitch); continue; }
      if (!isFinite(f1)) { for (let k = 0; k < 120; k++) consider(f0 + 2 * pad + k * pitch); continue; }
      if (f1 - f0 < 2 * pad) { consider((f0 + f1) / 2); continue; }
      // the grid is centred in the slot, so one line sits in its middle
      const n = Math.floor((f1 - f0 - 2 * pad) / pitch);
      const top = (f0 + f1) / 2 - (n * pitch) / 2;
      for (let k = 0; k <= n; k++) consider(top + k * pitch);
    }
    const y = best ?? r.want;
    out.set(r.key, y);
    taken.push({ g0: r.g0, g1: r.g1, y });
  }
  return out;
}

/** Crossings between the axis-aligned polylines of different edges. */
export function countCrossings(lines: [number, number][][]): number {
  const vs: { i: number; x: number; lo: number; hi: number }[] = [];
  const hs: { i: number; y: number; lo: number; hi: number }[] = [];
  lines.forEach((pts, i) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const [a, b] = [pts[k], pts[k + 1]];
      if (a[0] === b[0]) vs.push({ i, x: a[0], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) });
      else if (a[1] === b[1]) hs.push({ i, y: a[1], lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) });
    }
  });
  let n = 0;
  for (const v of vs) for (const h of hs) {
    if (v.i !== h.i && v.x > h.lo + 0.5 && v.x < h.hi - 0.5 && h.y > v.lo + 0.5 && h.y < v.hi - 0.5) n++;
  }
  return n;
}
