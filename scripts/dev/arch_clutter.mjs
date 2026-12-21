#!/usr/bin/env node
// How cluttered is the architecture map? (2026-12-17) Lays a model out under
// each lens, the way the live map does (atLevel, then buildArchLayout with
// chips), and counts what makes a map hard to read:
//
//   bunched   pairs of parallel segments of DIFFERENT edges closer than 6px
//             that run beside each other for 24px or more (lines a reader
//             cannot tell apart)
//   stacked   pairs closer than 1.5px: one line drawn on top of another
//   crossings segment crossings between different edges
//   pitch     the median distance between neighbouring parallel lines
//   hidden    labels the router found no spot for
//   size      the map's drawn extent, and the zoom that fits it on a laptop
//
//   node --experimental-strip-types --no-warnings scripts/dev/arch_clutter.mjs <architecture.json | project dir> [lens…]
//
// A project dir is built the way test/arch_route.test.mjs builds fixtures.
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { buildArchLayout, layoutBounds } from "../../src/webview/system/archLayout.ts";
import { atLevel, levelOf } from "../../src/webview/system/arch_levels.ts";

export function clutter(laid) {
  const segs = [];
  for (const e of laid.edges) {
    const pts = e.data?.points ?? [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if (a[0] === b[0]) segs.push({ id: e.id, v: true, c: a[0], lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) });
      else if (a[1] === b[1]) segs.push({ id: e.id, v: false, c: a[1], lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) });
    }
  }
  let bunched = 0, stacked = 0, crossings = 0;
  const gaps = [];
  for (const dir of [true, false]) {
    const list = segs.filter((s) => s.v === dir).sort((x, y) => x.c - y.c);
    for (let i = 0; i < list.length; i++) {
      let nearest = Infinity;
      for (let j = i + 1; j < list.length && list[j].c - list[i].c < 40; j++) {
        const [s, t] = [list[i], list[j]];
        if (s.id === t.id) continue;
        const run = Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo);
        if (run < 24) continue;
        const d = t.c - s.c;
        nearest = Math.min(nearest, d);
        if (d < 1.5) stacked++;
        else if (d < 6) bunched++;
      }
      if (isFinite(nearest)) gaps.push(nearest);
    }
  }
  const vs = segs.filter((s) => s.v), hs = segs.filter((s) => !s.v);
  for (const v of vs) for (const h of hs) {
    if (v.id === h.id) continue;
    if (v.c > h.lo + 0.5 && v.c < h.hi - 0.5 && h.c > v.lo + 0.5 && h.c < v.hi - 0.5) crossings++;
  }
  gaps.sort((a, b) => a - b);
  const b = layoutBounds(laid.nodes);
  return {
    nodes: laid.nodes.filter((n) => n.type === "archNode").length,
    edges: laid.edges.length,
    bunched, stacked, crossings,
    pitch: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)] * 10) / 10 : null,
    hidden: laid.edges.filter((e) => e.data?.labelClear === false).length,
    size: `${Math.round(b.w)}x${Math.round(b.h)}`,
    fitZoom: Math.round(Math.min(1160 / b.w, 700 / b.h) * 100) / 100,
  };
}

async function load(arg) {
  const p = resolve(arg);
  if (statSync(p).isFile()) return JSON.parse(readFileSync(p, "utf8"));
  const { buildPolyglotEnvelope } = await import("../regen_polyglot.mjs");
  const { buildStackIndex } = await import("../../src/server/stack.ts");
  const { buildCrossingIndex } = await import("../../src/server/crossings.ts");
  const { archModelForEnvelope } = await import("../../src/server/arch_envelope.ts");
  const env = buildPolyglotEnvelope(p).envelope;
  return archModelForEnvelope(env, buildStackIndex(env, p), buildCrossingIndex(env), p, undefined, { applyStore: false });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [arg, ...lenses] = process.argv.slice(2);
  if (!arg) { console.error("usage: arch_clutter.mjs <architecture.json | project dir> [lens…]"); process.exit(2); }
  const model = await load(arg);
  const rows = {};
  for (const lens of lenses.length ? lenses : ["overview", "tools", "flows", "payloads", "trust", "birdseye"]) {
    rows[lens] = clutter(buildArchLayout(atLevel(model, levelOf(lens)), lens, { chips: true }));
  }
  console.table(rows);
}
