// One grammar for a place in the viewer (2026-10-26, /vibegraph-control):
// a spec someone types, a URL fragment, and a JSON target, each the other's
// inverse; anything malformed refused, never coerced; and the panels and
// lenses it names are exactly the viewer's own.
//
//   npm run test:go-target
import { test } from "node:test";
import assert from "node:assert/strict";
import { GO_LENSES, GO_SHEETS, goHash, goSpec, parseGoHash, parseGoSpec, validateGoTarget } from "../src/shared/go_target.ts";
import { PANELS } from "../src/webview/panels/panels.ts";
import { ARCH_LENSES } from "../src/webview/system/arch_lens.ts";

// 2026-10-27: stage:<id>, a roadmap stage lit on the map
const SPECS = ["thread:app.py:main", "plan", "inbox", "board", "map", "map:flows", "map:flows:tool:fetch", "box:cluster:web:apps/site", "stage:readings-api", "rule:c3", "brief", "file:src/app.ts"];

test("spec, target and hash are each other's inverse", () => {
  for (const s of SPECS) {
    const p = parseGoSpec(s);
    assert.ok("target" in p, `${s}: ${p.error}`);
    assert.equal(goSpec(p.target), s);
    assert.deepEqual(parseGoHash(goHash(p.target)), p.target, s);
    assert.deepEqual(validateGoTarget(JSON.parse(JSON.stringify(p.target))), { target: p.target });
  }
  assert.deepEqual(parseGoSpec("map:flows:tool:fetch").target, { go: "map", lens: "flows", box: "tool:fetch" }, "a lens holds no colon; the box is the rest");
  assert.deepEqual(parseGoSpec("sheet:rules").target, { go: "sheet", id: "rules" });
  assert.equal(goHash({ go: "thread", id: "app.py:main" }), "#go=thread&id=app.py%3Amain");
});

test("a fragment an editor re-encoded is read through one more decode", () => {
  assert.deepEqual(parseGoHash("#go%3Dthread%26id%3Dapp.py%253Amain"), { go: "thread", id: "app.py:main" });
  assert.equal(parseGoHash("#section-2"), null);
  assert.equal(parseGoHash(""), null);
});

test("anything malformed is refused, never coerced", () => {
  for (const s of ["nowhere", "map:sideways", "thread:", "rule:", "box:", "stage:", "brief:x", "file:../etc/passwd", "sheet:kitchen"]) assert.ok("error" in parseGoSpec(s), s);
  assert.ok("error" in validateGoTarget({ go: "thread", id: "a\u0000b" }), "control characters");
  assert.ok("error" in validateGoTarget({ go: "thread", id: "x".repeat(513) }), "over 512");
  assert.ok("error" in validateGoTarget({ go: "map", lens: "sideways" }));
  assert.ok("error" in validateGoTarget(["go", "plan"]));
  assert.ok("error" in validateGoTarget(null));
  assert.equal(parseGoHash("#go=map&lens=sideways"), null);
});

test("the panels and lenses are the viewer's own", () => {
  assert.deepEqual([...GO_SHEETS], PANELS.map((p) => p.id));
  assert.deepEqual(GO_LENSES.slice(0, ARCH_LENSES.length), [...ARCH_LENSES]);
  assert.deepEqual(GO_LENSES.slice(ARCH_LENSES.length), ["config", "journeys", "resources", "decisions", "data"], "the map's GUI-only lenses (ArchPanel.tsx MapLens, gui_lenses.ts)");
});
