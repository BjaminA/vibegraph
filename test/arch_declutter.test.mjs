// The architecture map, declutter (2026-12-17).
//
// A real project's map drew its lines in bundles: every line through one gap
// between columns took one of a few x positions, so ten lines read as one
// thick line, and the labels sat on top of each other. Measured on that
// project's Overview: 71 pairs of lines under 6px apart over 24px or more, 32
// pairs drawn on top of each other. After this change: 3 and 1.
//
//   * lanes (arch_tracks.ts): the lines through one gap are ordered to cross
//     each other least, then packed into tracks; lines whose spans do not
//     overlap share a track; the gap widens to fit its tracks;
//   * channels: a line that crosses columns takes a row on a pitch grid,
//     clear of the other rows and of card ports;
//   * a card's busy side grows, so its ports are spread, not stacked;
//   * among the packer's layouts that read nearly as large, the one whose
//     lines cross least wins;
//   * filters (edgeClass.ts, useMapFilters.ts): line classes, label modes,
//     focus on hover. A hidden class leaves routing, never placement.
//
// The model below is synthetic and dense on purpose: four processes that all
// call the same eight tools, plus hops between them.
//
//   npm run test:arch-declutter
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildArchLayout, drawnCardHeight, PORT_PITCH } from "../src/webview/system/archLayout.ts";
import { archLensData } from "../src/server/arch_html.ts";
import { orderLanes, packTracks, assignChannels, countCrossings, laneCost } from "../src/webview/system/arch_tracks.ts";
import { classCounts, edgeClassOf } from "../src/webview/system/edgeClass.ts";
import { applyFocus, sanitiseFilters, DEFAULT_FILTERS } from "../src/webview/system/useMapFilters.ts";
import { clutter } from "../scripts/dev/arch_clutter.mjs";

const node = (id, kind, category, extra = {}) => ({ id, kind, label: id, sublabel: "", category, source: "derived", threads: [], refs: [], ...extra });
const edge = (from, to, kind, protocol = "HTTP", extra = {}) => ({ id: `${from}->${to}:${kind}`, from, to, kind, protocol, protocolBasis: "test", count: 1, threads: [], confidence: "path", refs: [], source: "derived", ...extra });

const PROCS = ["web", "api", "worker", "cli"];
const TOOLS = [
  ["pg", "database"], ["redis", "cache"], ["s3", "storage"], ["openai", "model"],
  ["stripe", "http"], ["github", "http"], ["slack", "http"], ["queue", "queue"],
];
const DENSE = {
  version: "1",
  nodes: [
    ...PROCS.map((p) => node(`cluster:${p}`, "cluster", "backend", { family: p, root: p, entryPoints: [p] })),
    ...TOOLS.map(([t, c]) => node(`tool:${t}`, "tool", c)),
  ],
  edges: [
    edge("cluster:web", "cluster:api", "http"),
    edge("cluster:api", "cluster:worker", "command", "exec"),
    edge("cluster:cli", "cluster:worker", "command", "exec"),
    edge("cluster:cli", "cluster:api", "http"),
    ...PROCS.flatMap((p) => TOOLS.map(([t, c]) => edge(`cluster:${p}`, `tool:${t}`, "uses", c === "database" ? "SQL · write" : c === "cache" ? "read" : "HTTPS"))),
  ],
  groups: [],
  unplaced: { tests: 0, unmatchedHops: 0, toolsPresentNotCalled: [], unattributedBoundaries: 0 },
  notes: [],
};

test("a dense map: no line drawn on another, none bunched, lines at a readable pitch", () => {
  const laid = buildArchLayout(DENSE, "tools", { chips: true });
  const c = clutter(laid);
  assert.ok(c.edges >= 32, `the tools lens draws every call into a tool (${c.edges})`);
  assert.equal(c.stacked, 0, `lines drawn on top of each other: ${JSON.stringify(c)}`);
  // two stubs left near each other: in that gap every lane order trades
  // them against crossings (a named limit; the real map had 71)
  assert.ok(c.bunched <= 2, `lines under 6px apart: ${JSON.stringify(c)}`);
  assert.ok(c.pitch === null || c.pitch >= 8, `median pitch ${c.pitch}`);
  for (const e of laid.edges) {
    const pts = e.data?.points ?? [];
    assert.ok(pts.length >= 2, `${e.id} is routed`);
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      assert.ok(a[0] === b[0] || a[1] === b[1], `${e.id} stays orthogonal`);
    }
  }
});

test("a busy card side grows so its ports spread", () => {
  const laid = buildArchLayout(DENSE, "tools", { chips: true });
  const busy = laid.nodes.filter((n) => n.type === "archNode" && n.data?.minH);
  assert.ok(busy.length > 0, "a process with eight lines out of one side asks for height");
  for (const n of busy) {
    const ys = new Set();
    for (const e of laid.edges) if (e.source === n.id) ys.add(e.data.points[0][1]);
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i] - sorted[i - 1] >= 8, `${n.id}: ports ${sorted.join(",")}`);
  }
});

test("lanes: order removes a needless crossing, spans that do not overlap share a track", () => {
  // a passes the gap left to right; b comes in from the left and turns back
  const a = { key: 1, yin: 0, yout: 100, inSide: "L", outSide: "R" };
  const b = { key: 2, yin: 50, yout: 150, inSide: "L", outSide: "L" };
  assert.equal(laneCost(a, b), 2, "b right of a: b's entry and a's exit each cross the other lane");
  assert.equal(laneCost(b, a), 0);
  const ordered = orderLanes([a, b]);
  assert.deepEqual(ordered.map((l) => l.key), [2, 1], "the turning lane goes left, and nothing crosses");
  const lo = { key: 3, yin: 0, yout: 20, inSide: "R", outSide: "L" };
  const hi = { key: 4, yin: 200, yout: 220, inSide: "R", outSide: "L" };
  const { track, count } = packTracks(orderLanes([lo, hi]));
  assert.equal(count, 1, "two lanes far apart share one track");
  assert.equal(track.get(3), track.get(4));
});

test("channels: rows over the same columns keep the pitch; a row keeps clear of a reserved one", () => {
  const free = [[0, 400]];
  const reqs = [1, 2, 3, 4].map((key) => ({ key, g0: 0, g1: 2, want: 200, free }));
  const at = assignChannels(reqs, [{ g0: 0, g1: 2, y: 200 }], 10);
  const ys = [...at.values()].sort((x, y) => x - y);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 10, `rows ${ys}`);
  for (const y of ys) assert.ok(Math.abs(y - 200) >= 10, `row ${y} sits on the reserved row`);
  assert.equal(countCrossings([[[0, 0], [10, 0]], [[5, -5], [5, 5]]]), 1);
});

test("filters: a hidden class leaves the drawing and the routing, never the card rows", () => {
  const all = buildArchLayout(DENSE, "tools", { chips: true });
  const counts = classCounts(DENSE.edges, DENSE.nodes);
  assert.equal(counts.write, 4, "SQL · write to a database is a write");
  assert.equal(counts.read, 4, "a read from a cache is a read");
  const noWrites = buildArchLayout(DENSE, "tools", { chips: true, hide: { classes: ["write"], unsure: false } });
  const byId = new Map(DENSE.nodes.map((n) => [n.id, n]));
  for (const e of noWrites.edges) {
    const rec = DENSE.edges.find((r) => r.id === e.id);
    if (rec) assert.notEqual(edgeClassOf(rec, byId.get(rec.to)), "write", `${e.id} is hidden`);
  }
  assert.ok(noWrites.edges.length < all.edges.length);
  assert.deepEqual(noWrites.classCounts, all.classCounts, "the bar's counts are what the lens holds, not what is drawn");
  assert.deepEqual(places(noWrites), places(all), "no card or group box moves, sideways included");
  const noCalls = buildArchLayout(DENSE, "tools", { chips: true, hide: { classes: ["call"], unsure: false } });
  assert.deepEqual(places(noCalls), places(all), "hiding most lines narrows no gap");
});

// Every card and group box by where it is drawn and how big.
const places = (l) => Object.fromEntries(l.nodes.map((n) => [n.id, [n.position.x, n.position.y, n.width ?? null, n.data?.minH ?? null]]));

test("a focused card's extra edges (placeEdges) are routed without moving a card", () => {
  const placement = DENSE.edges.filter((e) => !e.to.startsWith("tool:queue"));
  // same placement edges, fewer drawn (the Resources lens before a focus)
  const base = buildArchLayout({ ...DENSE, edges: placement }, "tools", { keepAll: true, placeEdges: placement });
  const focused = buildArchLayout(DENSE, "tools", { keepAll: true, placeEdges: placement });
  assert.ok(focused.edges.length > base.edges.length, "the extra edges are drawn");
  assert.deepEqual(places(focused), places(base));
});

test("each card's ports sit at least PORT_PITCH apart on every side, on the packing chosen", () => {
  const laid = buildArchLayout(DENSE, "tools", { chips: true });
  const sides = new Map();
  const at = (id, x, y) => {
    const n = laid.nodes.find((c) => c.id === id);
    const k = `${id}|${x <= n.position.x + 1 ? "L" : "R"}`;
    sides.set(k, [...(sides.get(k) ?? []), y]);
  };
  for (const e of laid.edges) {
    const p = e.data.points;
    at(e.source, p[0][0], p[0][1]);
    at(e.target, p[p.length - 1][0], p[p.length - 1][1]);
  }
  for (const [k, ys] of sides) {
    const s = [...new Set(ys)].sort((a, b) => a - b);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] - s[i - 1] >= PORT_PITCH - 0.01, `${k}: ${s.join(",")}`);
  }
});

test("the exported HTML and SVG draw each card as tall as the map does, so every line ends on its card", () => {
  const d = archLensData(DENSE, "tools");
  const laid = buildArchLayout(DENSE, "tools");
  for (const n of laid.nodes.filter((c) => c.type === "archNode")) {
    const out = d.nodes.find((c) => c.id === n.id);
    assert.equal(out.h, drawnCardHeight(n), n.id);
  }
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  for (const e of laid.edges) {
    const p = e.data.points;
    for (const [id, [, y]] of [[e.source, p[0]], [e.target, p[p.length - 1]]]) {
      const c = byId.get(id);
      assert.ok(y >= c.y && y <= c.y + c.h, `${e.id} ends at y ${y}, outside ${id} (${c.y}..${c.y + c.h})`);
    }
  }
});

test("focus: hovering a card lights its lines and neighbours; a trace already on wins; labels by mode", () => {
  const laid = buildArchLayout(DENSE, "tools", { chips: true });
  const id = "cluster:web";
  const f = applyFocus(laid.nodes, laid.edges, DEFAULT_FILTERS, id);
  for (const e of f.edges) {
    const on = e.source === id || e.target === id;
    assert.equal(!!e.data.lit, on, e.id);
    assert.equal(!!e.data.dim, !on, e.id);
  }
  const near = new Set(f.edges.filter((e) => e.data.lit).flatMap((e) => [e.source, e.target]));
  for (const n of f.nodes.filter((x) => x.type === "archNode")) assert.equal(!!n.data.dim, !near.has(n.id), n.id);

  const traced = laid.edges.map((e, i) => (i === 0 ? e : { ...e, data: { ...e.data, dim: true } }));
  const t = applyFocus(laid.nodes, traced, DEFAULT_FILTERS, id);
  assert.ok(t.nodes.every((n) => !n.data?.dim), "a trace on the map: focus stands aside");

  const none = applyFocus(laid.nodes, laid.edges, { ...DEFAULT_FILTERS, labels: "none" }, null);
  assert.ok(none.edges.every((e) => e.label === undefined), "labels off");
  const focused = applyFocus(laid.nodes, laid.edges, { ...DEFAULT_FILTERS, labels: "focus" }, id);
  for (const e of focused.edges) if (!(e.source === id || e.target === id)) assert.equal(e.label, undefined, e.id);
});

test("stored filters are input: junk is dropped, never trusted", () => {
  assert.deepEqual(sanitiseFilters(null), DEFAULT_FILTERS);
  const s = sanitiseFilters({ hide: { classes: ["write", "write", "nope", 3], unsure: "yes" }, labels: "loud", focus: 0 });
  assert.deepEqual(s.hide, { classes: ["write"], unsure: false });
  assert.equal(s.labels, "all");
  assert.equal(s.focus, true);
});
