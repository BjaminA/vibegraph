// The map's edge chips get the room they need, and keep their text
// (2026-10-28, a field review of the Overview lens).
//
// The chip budget had been the width of the edge's PROTOCOL label, floored at
// 80px: one payload key read `COMPA…` on an edge labelled `files` and in full
// on one labelled `HTTPS · model API`, and the cut was a JS slice, so no hover
// could recover it. Pinned: the live map asks the router for the chip row's
// width, which it gives by moving a placed label along its own line to a wider
// clear spot (never costing an edge its label); the same keys show whatever the
// label says; a chip that must still be cut keeps its whole text (CSS elides
// it) and "+N" names what it holds; the exported artifacts' layout (no chips)
// is untouched. And the groups pill's drift line counts the changes it used to
// call "moved".
//
//   npm run test:edge-chips
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { loadPlan } from "../src/server/plan_store.ts";
import { reconcilePlan } from "../src/server/plan_reconcile.ts";
import { loadTopology } from "../src/server/topology_store.ts";
import { enrichReal } from "../src/webview/system/arch_real.ts";
import { buildArchLayout, labelBox, CARD_W, cardHeight } from "../src/webview/system/archLayout.ts";
import { chipsFor, chipEdges, chipRowWidth, wantedChips, CHIP_ROW_MAX } from "../src/webview/system/edgeChips.ts";
import { driftSummary } from "../src/webview/system/drift_summary.ts";

const ROOT = "test/fixtures/system/views_demo";
let real;
before(() => {
  const env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  const stack = buildStackIndex(env, ROOT);
  const derived = archModelForEnvelope(env, stack, buildCrossingIndex(env), ROOT, undefined, { applyStore: false });
  const plan = loadPlan(ROOT);
  real = enrichReal(derived, { plan, rec: reconcilePlan(plan, env, stack, ROOT), topology: loadTopology(ROOT).topology, threads: env.threads });
});

const KEYS = ["COMPANY_NUMBER", "REG_NUMBER", "SIC", "NAME"];
const edge = { id: "e", from: "a", to: "b", kind: "uses", protocol: "files", protocolBasis: "", count: 1, threads: [], confidence: "called", refs: [], source: "derived",
  payloads: [{ side: "caller", source: "derived", text: "save({ COMPANY_NUMBER, REG_NUMBER, SIC, NAME })", keys: KEYS }] };
const m = { nodes: [], edges: [edge], groups: [] };
const keysOf = (chips) => chips.filter((c) => c.kind === "key").map((c) => c.text);

test("the room is the chip row's, so the label's length no longer decides what a key shows", () => {
  const shown = ["files", "HTTPS · model API"].map((label) => {
    const w = Math.max(labelBox(label).w, chipRowWidth(wantedChips(edge, m, label)));
    assert.equal(w, CHIP_ROW_MAX, `${label}: the row asks for its own width, capped`);
    return keysOf(chipsFor(edge, m, label, w));
  });
  assert.deepEqual(shown[0], shown[1]);
  assert.equal(shown[0][0], "COMPANY_NUMBER", "whole, where it had been COMP…");
});

test("a chip that must be cut keeps its whole text; +N names what it holds", () => {
  const chips = chipsFor(edge, m, "files", 120);
  const first = chips[0];
  assert.equal(first.text, "COMPANY_NUMBER");
  assert.ok(first.max > 30 && first.max < 112, `elided by CSS to ${first.max}px`);
  const more = chips.at(-1);
  assert.equal(more.kind, "more");
  assert.deepEqual(more.rest, ["REG_NUMBER", "SIC", "NAME", "files"]);
  assert.ok(!chips.some((c) => c.text.endsWith("…")), "nothing sliced");
});

test("on a laid-out map the chips fill what the router granted, and every key is whole", () => {
  const laid = buildArchLayout(real, "payloads", { chips: true });
  const chipped = chipEdges(laid.edges, real).filter((e) => e.data.chips);
  assert.ok(chipped.length > 0, "views_demo carries keys on its edges");
  for (const e of chipped) {
    // what the router was asked for: the full label's box, or the chip row's
    const want = wantedChips(e.data.edge, real, e.data.fullLabel);
    const asked = Math.max(labelBox(e.data.fullLabel).w, chipRowWidth(want));
    assert.ok(e.data.labelW <= asked, `${e.id}: never more than it asked for`);
    const keys = new Set((e.data.edge.payloads ?? []).flatMap((p) => p.keys ?? []));
    for (const k of keysOf(e.data.chips)) assert.ok(keys.has(k), `${e.id}: ${k} is a whole key`);
  }
});

test("without chips (the exported artifacts) the router is asked for the label's width, as before", () => {
  const laid = buildArchLayout(real, "payloads");
  for (const e of laid.edges) if (e.data.labelW !== undefined) assert.ok(e.data.labelW <= labelBox(e.data.fullLabel).w, e.id);
});

test("asking for chip room costs no edge its label: placement is the label's, a wider spot is only taken where clear", () => {
  for (const lens of ["overview", "payloads"]) {
    const labelled = (l) => l.edges.filter((e) => e.data.labelClear).map((e) => e.id).sort();
    const plain = buildArchLayout(real, lens), chipped = buildArchLayout(real, lens, { chips: true });
    assert.deepEqual(labelled(chipped), labelled(plain), lens);
    const w = new Map(plain.edges.map((e) => [e.id, e.data.labelW ?? 0]));
    for (const e of chipped.edges) assert.ok((e.data.labelW ?? 0) >= w.get(e.id), `${lens} ${e.id}: never narrower`);
    // and every chip row's spot touches no card and no other label
    const cardsAt = chipped.nodes.filter((n) => n.type === "archNode").map((n) => ({ x: n.position.x, y: n.position.y, w: CARD_W, h: cardHeight(n.data.node) }));
    const spots = chipped.edges.filter((e) => e.data.labelClear && e.data.labelAt).map((e) => ({ id: e.id, x: e.data.labelAt.cx - e.data.labelW / 2, y: e.data.labelAt.cy - 12, w: e.data.labelW, h: 24 }));
    const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const s of spots) {
      assert.ok(!cardsAt.some((c) => meet(s, c)), `${lens} ${s.id} sits on a card`);
      assert.ok(!spots.some((o) => o !== s && meet(s, o)), `${lens} ${s.id} sits on another label`);
    }
  }
});

test("the drift line counts what it used to call 'moved'", () => {
  const base = { level: "minor", unplaced: [], added: [], removed: [], deployAdded: [], plannedAdded: [], emptied: [], reasons: ["2 new entry points: a:x, a:y"], since: "2026-10-26" };
  assert.equal(driftSummary({ ...base, entriesAdded: ["a:x", "a:y"] }), "2 new entry points");
  assert.equal(driftSummary({ ...base, removed: ["c"], staleNames: [{ box: "b", name: "B", was: [], now: [] }] }), "1 gone · 1 stale name");
  assert.equal(driftSummary(base), "1 change");
});
