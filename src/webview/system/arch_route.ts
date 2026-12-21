// Orthogonal edge routing for the architecture map, one function for every
// surface that draws it: the GUI map (archLayout.ts → ArchEdge), the
// self-contained architecture.html (arch_html.ts) and the Archify adapter
// (arch_archify.ts). Written after reviews/m-arch/COMPARE.md measured our
// own artifact drawing 8 of 13 (next_demo) and 16 of 40 (a private production codebase) edges
// THROUGH unrelated cards, while the adapter, which already routed through
// empty lanes, drew none.
//
// The picture is columns of cards. An edge only ever runs:
//   - horizontally inside its own card's column band, at the card's port;
//   - vertically in a GAP between two column bands (a lane);
//   - horizontally across intermediate columns only at a y no card in those
//     columns occupies (a channel).
// So no segment can cross a card by construction; the test re-checks it.
//   forward  (column a < b): leave A's RIGHT side, enter B's LEFT side;
//   backward (a > b):        leave A's LEFT side,  enter B's RIGHT side;
//   same column:             leave A's RIGHT side, down the lane beside the
//                            column, enter B's RIGHT side.
// Ports on one side of a card are spread along it (optional: Archify anchors
// at the midpoint when an edge carries explicit points, so its adapter turns
// spreading off). Labels are placed by trying positions along the edge's own
// segments and taking the first that overlaps no card and no label already
// placed; when none is free, the longest segment's midpoint is used and
// reported.
//
// 2026-12-17 — where inside a gap or a channel a line runs is arch_tracks.ts:
// lanes ordered to cross least and packed into tracks, channels on a grid
// that never puts two lines within a pitch of each other. With `widen`, a gap
// whose tracks do not fit at that pitch is made wider and everything right of
// it moves over: the caller applies `shiftX` to what it draws (routeMap).
//
// Pure and deterministic: same boxes and edges in, same points out.

import { orderLanes, packTracks, assignChannels, type Lane, type Side, type ChannelReq, type ChannelAt } from "./arch_tracks.ts";

/** The narrowest a truncated label may get (about five characters and an ellipsis). */
const MIN_LABEL_W = 56;

export interface RouteBox { id: string; x: number; y: number; w: number; h: number; col: number }
/** `labelWantW` (2026-10-28): the room the label would like (a chip row's).
 *  Placement is labelW's, as it always was; afterwards a placed label is
 *  widened where it sits, as far as it stays clear, so asking for more never
 *  costs an edge the spot it had. */
export interface RouteEdgeIn { id: string; from: string; to: string; labelW: number; labelH: number; labelWantW?: number }
export interface RouteRect { x: number; y: number; w: number; h: number }
export interface RouteOut {
  points: [number, number][];
  /** the label's CENTRE, or null when the edge has no label. */
  label: { cx: number; cy: number } | null;
  /** false when no label position was free of cards and other labels. */
  labelClear: boolean;
  /** the width the label got: its full labelW, or less when only a narrower
   *  spot was free (the caller truncates the text to it and keeps the full
   *  text in a title — a hidden main label is worse than a shortened one). */
  labelW?: number;
  /** 2026-12-07: true when the only free spot lies on another edge's line
   *  (edges leaving one card side by side): the caller draws this edge above
   *  the others, so their lines do not run through its text. */
  labelOverLine?: boolean;
}
export interface RouteOptions {
  /** spread several ports on one side of a card along that side. */
  spreadPorts: boolean;
  /** the height of the side a port may sit on, from the card's top (the card
   *  may be taller); `anchor`, where a single port sits (default: the middle). */
  portBand: (b: RouteBox) => { top: number; bottom: number; anchor?: number };
  /** width of the lane gap to the right of the LAST column (same-column edges there). */
  gapAfterLast: number;
  /** extra rectangles labels must not cover (group headers). */
  obstacles?: RouteRect[];
  /** 2026-12-17: widen a lane gap until its tracks sit this many px apart. */
  widen?: number;
  /** the widening per gap (by column ordinal), taken as given instead of
   *  computed: a caller routing a subset of its edges keeps the gaps the
   *  whole set needed (RouteResult.gapExtra), so no column moves. */
  gapExtra?: Map<number, number>;
  /** false: lines only, no label spots (a layout comparing placements). */
  labels?: boolean;
}
export interface RouteResult {
  routes: Map<string, RouteOut>;
  /** where an x of the input moves to once the gaps are widened (identity without `widen`). */
  shiftX: (x: number) => number;
  /** the widening each gap got, by column ordinal (see RouteOptions.gapExtra). */
  gapExtra: Map<number, number>;
}

type Pt = [number, number];
const CARD_PAD = 8;   // a channel keeps this far from a card, vertically
const LANE_MARGIN = 16;
/** A widened gap stops growing here; past it the tracks close up instead. */
const MAX_GAP = 640;
const CHANNEL_PITCH = 10;

export function routeEdges(boxesIn: RouteBox[], edges: RouteEdgeIn[], opts: RouteOptions): Map<string, RouteOut> {
  return routeMap(boxesIn, edges, opts).routes;
}

export function routeMap(boxesIn: RouteBox[], edges: RouteEdgeIn[], opts: RouteOptions): RouteResult {
  const out = new Map<string, RouteOut>();
  const boxes = new Map(boxesIn.map((b) => [b.id, b]));
  const cols = [...new Set(boxesIn.map((b) => b.col))].sort((a, b) => a - b);
  const ord = new Map(cols.map((c, i) => [c, i]));
  const bandOf = cols.map((c) => {
    const inCol = boxesIn.filter((b) => b.col === c);
    return { left: Math.min(...inCol.map((b) => b.x)), right: Math.max(...inCol.map((b) => b.x + b.w)), boxes: inCol };
  });
  /** the gap to the right of column ordinal i, before any widening. */
  const gapLeft = (i: number) => bandOf[i].right;
  const gapWidth = (i: number) => (i + 1 < bandOf.length ? bandOf[i + 1].left : bandOf[i].right + opts.gapAfterLast) - bandOf[i].right;
  const live = edges.filter((e) => boxes.has(e.from) && boxes.has(e.to) && e.from !== e.to);

  // 1. sides, then ports.
  type Plan = { e: RouteEdgeIn; a: RouteBox; b: RouteBox; oa: number; ob: number; fromSide: "left" | "right"; toSide: "left" | "right"; sy: number; ey: number };
  const plans: Plan[] = live.map((e) => {
    const a = boxes.get(e.from)!, b = boxes.get(e.to)!;
    const oa = ord.get(a.col)!, ob = ord.get(b.col)!;
    const fromSide = oa > ob ? "left" : "right";
    const toSide = oa < ob ? "left" : "right";
    return { e, a, b, oa, ob, fromSide, toSide, sy: 0, ey: 0 };
  });
  const anchorOf = (b: RouteBox) => { const p = opts.portBand(b); return b.y + (p.anchor ?? (p.top + p.bottom) / 2); };
  const ports = new Map<string, { plan: Plan; end: "s" | "t"; other: number }[]>();
  for (const p of plans) {
    const ks = `${p.a.id}|${p.fromSide}`, kt = `${p.b.id}|${p.toSide}`;
    ports.set(ks, [...(ports.get(ks) ?? []), { plan: p, end: "s", other: anchorOf(p.b) }]);
    ports.set(kt, [...(ports.get(kt) ?? []), { plan: p, end: "t", other: anchorOf(p.a) }]);
  }
  for (const [k, list] of ports) {
    const box = boxes.get(k.split("|")[0])!;
    const band = opts.portBand(box);
    list.sort((x, y) => x.other - y.other || x.plan.e.id.localeCompare(y.plan.e.id));
    // spread around the anchor, kept inside the band: a few ports stay by
    // the icon row, many use the whole side
    const step = opts.spreadPorts && list.length > 1 ? Math.min(12, (band.bottom - band.top) / (list.length - 1)) : 0;
    const total = step * (list.length - 1);
    const lo = box.y + band.top, hi = box.y + band.bottom - total;
    const start = Math.max(lo, Math.min(hi, anchorOf(box) - total / 2));
    list.forEach((it, i) => {
      const y = start + i * step;
      if (it.end === "s") it.plan.sy = y; else it.plan.ey = y;
    });
  }

  // 2. the free rows across columns lo..hi.
  const occupied = (i: number) => bandOf[i].boxes.map((b) => [b.y - CARD_PAD, b.y + b.h + CARD_PAD] as [number, number]);
  const isFree = (y: number, lo: number, hi: number) => {
    for (let i = lo; i <= hi; i++) for (const [t, bt] of occupied(i)) if (y > t && y < bt) return false;
    return true;
  };
  const freeRows = (lo: number, hi: number): [number, number][] => {
    const iv: [number, number][] = [];
    for (let i = lo; i <= hi; i++) iv.push(...occupied(i));
    iv.sort((x, y) => x[0] - y[0]);
    const merged: [number, number][] = [];
    for (const r of iv) { const last = merged[merged.length - 1]; if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]); }
    const free: [number, number][] = [];
    let cur = -Infinity;
    for (const [t, b] of merged) { if (t > cur) free.push([cur, t]); cur = Math.max(cur, b); }
    free.push([cur, Infinity]);
    return free;
  };

  // 3. shapes. A run that crosses columns straight at its port's y is kept
  // when no other straight run sits within a pitch of it over the same gaps;
  // the rest take a channel (arch_tracks.assignChannels).
  type Kind = "same" | "straight" | "adjacent" | "runS" | "runE" | "channel";
  const reserved: ChannelAt[] = [];
  const reqs: ChannelReq[] = [];
  const clash = (g0: number, g1: number, y: number) => reserved.some((c) => c.g0 <= g1 && g0 <= c.g1 && Math.abs(c.y - y) < CHANNEL_PITCH - 0.5);
  const kinds = plans.map((p, i): { kind: Kind; g0: number; g1: number } => {
    const { oa, ob, sy, ey } = p;
    if (oa === ob) return { kind: "same", g0: oa, g1: oa };
    const fwd = oa < ob;
    const g0 = fwd ? oa : oa - 1, g1 = fwd ? ob - 1 : ob;
    if (g0 === g1) return { kind: Math.abs(sy - ey) < 1 ? "straight" : "adjacent", g0, g1 };
    const lo = Math.min(oa, ob) + 1, hi = Math.max(oa, ob) - 1;
    const r0 = Math.min(g0, g1), r1 = Math.max(g0, g1);
    for (const [kind, y] of [["runS", sy], ["runE", ey]] as const) {
      if (isFree(y, lo, hi) && !clash(r0, r1, y)) { reserved.push({ g0: r0, g1: r1, y }); return { kind, g0, g1 }; }
    }
    reqs.push({ key: i, g0: r0, g1: r1, want: (sy + ey) / 2, free: freeRows(lo, hi) });
    return { kind: "channel", g0, g1 };
  });
  // every port's stub runs through the gap beside its card: a channel row on
  // the same y would be drawn over it where the two meet
  const stubs: ChannelAt[] = plans.flatMap((p) => {
    const ga = p.fromSide === "right" ? p.oa : p.oa - 1, gb = p.toSide === "left" ? p.ob - 1 : p.ob;
    return [{ g0: ga, g1: ga, y: p.sy, near: 4 }, { g0: gb, g1: gb, y: p.ey, near: 4 }];
  });
  const channelY = assignChannels(reqs, [...reserved, ...stubs], CHANNEL_PITCH, CARD_PAD);

  // x of a box once the gaps left of it are widened (filled in step 4)
  const shiftOrd = cols.map(() => 0);
  const bx = (b: RouteBox) => b.x + shiftOrd[ord.get(b.col)!];
  type Shape = { plan: Plan; lanes: { gap: number; lane: Lane }[]; build: (lx: number[]) => Pt[] };
  let laneKey = 0;
  const shapes: Shape[] = plans.map((p, i) => {
    const { kind, g0, g1 } = kinds[i];
    const { a, b, sy, ey } = p;
    const S = (): Pt => [p.fromSide === "right" ? bx(a) + a.w : bx(a), sy];
    const T = (): Pt => [p.toSide === "left" ? bx(b) : bx(b) + b.w, ey];
    const [inSide, outSide]: [Side, Side] = kind === "same" ? ["L", "L"] : p.oa < p.ob ? ["L", "R"] : ["R", "L"];
    const lane = (gap: number, yin: number, yout: number) => ({ gap, lane: { key: laneKey++, yin, yout, inSide, outSide } });
    const bent = (gap: number) => ({ plan: p, lanes: [lane(gap, sy, ey)], build: ([lx]: number[]) => [S(), [lx, sy], [lx, ey], T()] as Pt[] });
    if (kind === "straight") return { plan: p, lanes: [], build: () => [S(), [T()[0], sy]] };
    if (kind === "same" || kind === "adjacent" || kind === "runE") return bent(g0);
    if (kind === "runS") return bent(g1);
    const hy = channelY.get(i)!;
    return {
      plan: p,
      lanes: [lane(g0, sy, hy), lane(g1, hy, ey)],
      build: ([l0, l1]) => [S(), [l0, sy], [l0, hy], [l1, hy], [l1, ey], T()],
    };
  });

  // 4. lanes: per gap, ordered and packed into tracks; a gap too narrow for
  // its tracks at `widen` px is widened, and every column right of it moves.
  const perGap = new Map<number, { shape: Shape; idx: number; lane: Lane }[]>();
  for (const s of shapes) s.lanes.forEach((l, idx) => perGap.set(l.gap, [...(perGap.get(l.gap) ?? []), { shape: s, idx, lane: l.lane }]));
  const gapTracks = new Map<number, { track: Map<number, number>; count: number }>();
  const extra = new Map<number, number>(opts.gapExtra ?? []);
  for (const [g, list] of perGap) {
    const bentLanes = list.map((it) => it.lane).filter((l) => Math.abs(l.yin - l.yout) >= 1);
    const packed = packTracks(orderLanes(bentLanes));
    gapTracks.set(g, packed);
    if (opts.widen && !opts.gapExtra && packed.count > 1) {
      const need = Math.min(MAX_GAP, (packed.count - 1) * opts.widen + 2 * LANE_MARGIN);
      extra.set(g, Math.max(0, need - gapWidth(g)));
    }
  }
  for (let i = 1; i < cols.length; i++) shiftOrd[i] = shiftOrd[i - 1] + (extra.get(i - 1) ?? 0);
  const laneX = new Map<Shape, number[]>();
  for (const [g, list] of perGap) {
    const { track, count } = gapTracks.get(g)!;
    const width = gapWidth(g) + (extra.get(g) ?? 0);
    const centre = gapLeft(g) + shiftOrd[g] + width / 2;
    const step = count > 1 ? Math.max(1, Math.min(14, (width - 2 * LANE_MARGIN) / (count - 1))) : 0;
    for (const it of list) {
      const t = track.get(it.lane.key);
      const xs = laneX.get(it.shape) ?? [];
      xs[it.idx] = t === undefined ? centre : centre + (t - (count - 1) / 2) * step;
      laneX.set(it.shape, xs);
    }
  }
  // An x of the input moves by every widening whose gap's middle lies left of it.
  const mids = [...extra].filter(([, d]) => d > 0).map(([g, d]) => ({ at: gapLeft(g) + gapWidth(g) / 2, d }));
  const shiftX = (x: number) => x + mids.reduce((s, m) => s + (m.at < x ? m.d : 0), 0);

  // 5. points, simplified (no zero-length or collinear middle points).
  const routed: { e: RouteEdgeIn; pts: Pt[] }[] = shapes.map((s) => ({ e: s.plan.e, pts: simplify(s.build(laneX.get(s) ?? [])) }));

  if (opts.labels === false) {
    for (const { e, pts } of routed) out.set(e.id, { points: pts, label: null, labelClear: true });
    return { routes: out, shiftX, gapExtra: extra };
  }

  // 6. labels: first free spot along the edge's own segments.
  const cards: RouteRect[] = [
    ...boxesIn.map((b) => ({ x: bx(b), y: b.y, w: b.w, h: b.h })),
    ...(opts.obstacles ?? []).map((o) => ({ ...o, x: shiftX(o.x), w: shiftX(o.x + o.w) - shiftX(o.x) })),
  ];
  const placed: RouteRect[] = [];
  const placedAt = new Map<string, number>();
  const hits = (r: RouteRect, list: RouteRect[], pad: number) =>
    list.some((o) => r.x < o.x + o.w + pad && o.x < r.x + r.w + pad && r.y < o.y + o.h + pad && o.y < r.y + r.h + pad);
  // Every routed segment, by edge: a label that covers ANOTHER edge's line
  // cannot say which line it names (2026-09-25: most labels on most maps did,
  // e.g. an "SSH" label sitting on the HTTP line into `fetch`).
  const lines = routed.flatMap(({ e, pts }) => pts.slice(0, -1).map((p, i) => ({ id: e.id, a: p, b: pts[i + 1] })));
  const onOtherLine = (r: RouteRect, id: string) => lines.some((s) => s.id !== id
    && Math.max(Math.min(s.a[0], s.b[0]), r.x + 1) <= Math.min(Math.max(s.a[0], s.b[0]), r.x + r.w - 1)
    && Math.max(Math.min(s.a[1], s.b[1]), r.y + 1) <= Math.min(Math.max(s.a[1], s.b[1]), r.y + r.h - 1));
  // Preference, most legible first: along a HORIZONTAL run of its own line
  // (the label reads along the line it names) clear of every other line; then
  // any of its segments clear of other lines; then the old rule (clear of
  // cards and labels only). Each pass tries full width before truncating —
  // a shortened label that is unambiguous beats a full one that is not (the
  // full text stays in the edge's title and the inspector).
  // A last, finer pass (every 5% of every segment) recovers labels the
  // clearer passes crowded out: a hidden label is the other failure.
  const T_STEPS = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9];
  const T_FINE = Array.from({ length: 19 }, (_, i) => (i + 1) / 20);
  const PASSES = [
    { horizontal: true, avoidLines: true, ts: T_STEPS },
    { horizontal: false, avoidLines: true, ts: T_STEPS },
    { horizontal: true, avoidLines: false, ts: T_STEPS },
    { horizontal: false, avoidLines: false, ts: T_STEPS },
    { horizontal: false, avoidLines: false, ts: T_FINE },
  ];
  const segsOf = (pts: Pt[]) => pts.slice(0, -1).map((p, i) => ({ a: p, b: pts[i + 1], len: Math.abs(pts[i + 1][0] - p[0]) + Math.abs(pts[i + 1][1] - p[1]) }))
    .map((s, i) => ({ ...s, i }))
    .sort((x, y) => y.len - x.len || x.i - y.i);
  const rectAt = (cx: number, cy: number, w: number, h: number): RouteRect => ({ x: cx - w / 2, y: cy - h / 2, w, h });
  /** The first free spot along the edge's own segments, by pass, then width, then segment. */
  const spot = (e: RouteEdgeIn, segs: ReturnType<typeof segsOf>, widths: number[], passes: typeof PASSES, others: RouteRect[]) => {
    for (const pass of passes) {
      for (const tryW of widths) {
        for (const s of segs) {
          if (pass.horizontal && Math.abs(s.a[1] - s.b[1]) > 0.5) continue;
          for (const t of pass.ts) {
            const cx = s.a[0] + (s.b[0] - s.a[0]) * t, cy = s.a[1] + (s.b[1] - s.a[1]) * t;
            const r = rectAt(cx, cy, tryW, e.labelH);
            if (hits(r, cards, 2) || hits(r, others, 2)) continue;
            if (pass.avoidLines && onOtherLine(r, e.id)) continue;
            return { cx, cy, w: tryW };
          }
        }
      }
    }
    return null;
  };
  for (const { e, pts } of routed) {
    if (!e.labelW) { out.set(e.id, { points: pts, label: null, labelClear: true }); continue; }
    const segs = segsOf(pts);
    const widths = [...new Set([e.labelW, ...[0.75, 0.55, 0.4].map((f) => Math.max(MIN_LABEL_W, Math.round(e.labelW * f)))])]
      .filter((w) => w <= e.labelW);
    const found = spot(e, segs, widths, PASSES, placed);
    const chosen = found ? { cx: found.cx, cy: found.cy } : { cx: (segs[0].a[0] + segs[0].b[0]) / 2, cy: (segs[0].a[1] + segs[0].b[1]) / 2 };
    const w = found?.w ?? e.labelW;
    if (found) { placedAt.set(e.id, placed.length); placed.push(rectAt(chosen.cx, chosen.cy, w, e.labelH)); }
    out.set(e.id, { points: pts, label: chosen, labelClear: !!found, labelW: w });
  }
  // 7. 2026-10-28: a placed label that wants more room (labelWantW, a chip
  // row) moves along its own line to the widest spot that is clear of cards,
  // every other label and every other line, or stays where it is. Placement
  // above is the plain label's, so asking for more never hides one.
  const WIDEN = [{ horizontal: true, avoidLines: true, ts: T_FINE }, { horizontal: false, avoidLines: true, ts: T_FINE },
    { horizontal: true, avoidLines: false, ts: T_FINE }, { horizontal: false, avoidLines: false, ts: T_FINE }];
  for (const { e, pts } of routed) {
    const o = out.get(e.id), i = placedAt.get(e.id);
    const have = o?.labelW ?? 0;
    if (!e.labelWantW || !o?.label || i === undefined || e.labelWantW <= have) continue;
    const tries = [e.labelWantW, ...[0.85, 0.7, 0.55].map((f) => Math.round(e.labelWantW! * f))].filter((x) => x > have);
    const found = spot(e, segsOf(pts), tries, WIDEN, placed.filter((_, j) => j !== i));
    if (!found) continue;
    placed[i] = rectAt(found.cx, found.cy, found.w, e.labelH);
    o.label = { cx: found.cx, cy: found.cy };
    o.labelW = found.w;
  }
  for (const [id, o] of out) {
    if (o.label && o.labelClear && o.labelW && onOtherLine(rectAt(o.label.cx, o.label.cy, o.labelW, routed.find((r) => r.e.id === id)!.e.labelH), id)) o.labelOverLine = true;
  }
  return { routes: out, shiftX, gapExtra: extra };
}

function simplify(pts: Pt[]): Pt[] {
  const r: Pt[] = [];
  for (const p of pts) {
    const last = r[r.length - 1];
    if (last && Math.abs(last[0] - p[0]) < 0.5 && Math.abs(last[1] - p[1]) < 0.5) continue;
    r.push([Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  }
  for (let i = 1; i < r.length - 1; ) {
    const [a, b, c] = [r[i - 1], r[i], r[i + 1]];
    if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) r.splice(i, 1); else i++;
  }
  return r;
}

/** An SVG path through the points with small rounded corners. */
export function roundedPath(pts: [number, number][], radius = 8): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const r = Math.min(radius, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const ax = x - Math.sign(x - px) * r, ay = y - Math.sign(y - py) * r;
    const bx = x + Math.sign(nx - x) * r, by = y + Math.sign(ny - y) * r;
    d += ` L${ax},${ay} Q${x},${y} ${bx},${by}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return `${d} L${lx},${ly}`;
}
