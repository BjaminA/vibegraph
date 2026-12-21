// The shared tooltip's reading and placement (src/webview/controls/tip.ts),
// and the missing-deps chip text (src/webview/depsTip.ts).
//
//   npm run test:tip
import { test } from "node:test";
import assert from "node:assert/strict";
import { readTip, codeRuns, placeTip } from "../src/webview/controls/tip.ts";

test("text before ' — ' is the heading when short; a long lead stays a line", () => {
  assert.deepEqual(readTip("Plan — a hypothetical design; not the code"),
    { title: "Plan", lines: ["a hypothetical design; not the code"] });
  assert.deepEqual(readTip("Close code view"), { lines: ["Close code view"] });
  const long = "A sentence far longer than any heading should ever be in a tooltip — then more";
  assert.deepEqual(readTip(long), { lines: [long] });
  // a dash on a later line is not a heading
  assert.deepEqual(readTip("first line\nsecond — line"), { lines: ["first line", "second — line"] });
  // an explicit title wins and keeps every line, blank ones too
  assert.deepEqual(readTip("a\n\nb", "Heading"), { title: "Heading", lines: ["a", "", "b"] });
});

test("backticks mark code runs", () => {
  assert.deepEqual(codeRuns("`curl_cffi` · imported by x.py"),
    [{ code: true, text: "curl_cffi" }, { code: false, text: " · imported by x.py" }]);
  assert.deepEqual(codeRuns("plain"), [{ code: false, text: "plain" }]);
});

test("placed below and centred, kept inside the window, above only when below has no room", () => {
  const view = { width: 1000, height: 800 };
  const size = { width: 200, height: 60 };
  // centred under a button in the middle
  assert.deepEqual(placeTip({ left: 450, top: 10, width: 100, height: 30 }, size, view),
    { left: 400, top: 48, side: "below" });
  // a button at the right edge: the tip is pulled in, 8px from the edge
  assert.equal(placeTip({ left: 960, top: 10, width: 30, height: 30 }, size, view).left, 792);
  // at the left edge: 8px from it
  assert.equal(placeTip({ left: 0, top: 10, width: 30, height: 30 }, size, view).left, 8);
  // near the bottom: above
  assert.deepEqual(placeTip({ left: 450, top: 760, width: 100, height: 30 }, size, view),
    { left: 400, top: 692, side: "above" });
});

test("the deps chip lists who imports each package and whether a manifest names it, never a pip line", async () => {
  const { depsTip, depsHeading } = await import("../src/webview/depsTip.ts");
  const text = depsTip([
    { module: "curl_cffi", files: ["app/harvest/fetching.py"] },
    { module: "requests", files: ["a.py", "b.py", "c.py"], declaredIn: "requirements.txt" },
  ]);
  assert.match(text, /^`curl_cffi` · imported by app\/harvest\/fetching\.py · no requirements file names it$/m);
  assert.match(text, /^`requests` · imported by a\.py and 2 more · named in requirements\.txt$/m);
  assert.doesNotMatch(text, /pip install/);
  assert.equal(depsHeading(1), "1 package not installed for VibeGraph");
  assert.equal(depsHeading(3), "3 packages not installed for VibeGraph");
  const many = depsTip(Array.from({ length: 9 }, (_, i) => ({ module: `m${i}`, files: ["x.py"] })));
  assert.match(many, /^and 3 more$/m);
});
