// THE PROJECT'S DATA AND CACHE FOLDERS (2026-10-27, src/server/data_layout.ts):
// every folder with no parsed source beneath it, taken at its top and summed
// as a tree; a code folder walked on for data inside it; tool and build
// folders beside code left out, a cache's own `out/` kept; a dozen files or
// fewer listed; a symlink never followed; the walk bounded.
//
//   npm run test:data-layout
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { scanDataLayout, dataLayoutNow } from "../src/server/data_layout.ts";

function project() {
  const root = mkdtempSync(join(tmpdir(), "vg-data-"));
  const put = (rel, bytes = 10) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), "x".repeat(bytes)); };
  put("api/app.py", 30); put("api/static/logo.png", 500); put("README.md", 40);
  put("data/pump.csv", 100); put("data/raw/a.csv", 50); put("data/raw/b.csv", 50);
  for (let i = 1; i <= 15; i++) put(`output_cache/accounts/${i}.json`, 20);
  put("output_cache/prices/p.json", 1000); put("output_cache/out/run.bin", 5);
  put("node_modules/x/index.js"); put("build/bundle.js"); put(".vibegraph/plan.json"); put("api/__pycache__/app.pyc");
  return root;
}
const byPath = (dirs, out = new Map()) => { for (const d of dirs) { out.set(d.path, d); byPath(d.dirs, out); } return out; };

test("data folders at their top, a code folder walked on, tool and build folders left out", () => {
  const root = project();
  try {
    const l = scanDataLayout(root, ["api/app.py"]);
    assert.deepEqual(l.roots.map((d) => d.path), ["api/static", "data", "output_cache"], "node_modules, build, .vibegraph and __pycache__ are not data; README beside code is not listed");
    assert.equal(l.truncated, false);
    const all = byPath(l.roots);
    const cache = all.get("output_cache");
    assert.deepEqual([cache.files, cache.bytes], [17, 15 * 20 + 1000 + 5]);
    assert.deepEqual(cache.dirs.map((d) => d.name), ["prices", "accounts", "out"], "largest first; a cache's own out/ is data");
    assert.deepEqual(cache.exts[0], { ext: "json", n: 16 });
    const accounts = all.get("output_cache/accounts");
    assert.deepEqual([accounts.list.length, accounts.ownFiles], [0, 15], "over a dozen: counted, not listed");
    assert.deepEqual(all.get("output_cache/prices").list, [{ name: "p.json", bytes: 1000 }]);
    assert.deepEqual([all.get("data").files, all.get("data").list.map((f) => f.name)], [3, ["pump.csv"]]);
    assert.ok(l.leftOut.includes("node_modules"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a project with no code: its top folders are data; a symlink is not followed; the walk is bounded", () => {
  const root = project();
  try {
    symlinkSync(tmpdir(), join(root, "data", "elsewhere"));
    const none = scanDataLayout(root, []);
    assert.deepEqual(none.roots.map((d) => d.path), ["api", "data", "output_cache"], "no code at all: every top folder is data (build/ and node_modules still left out)");
    assert.equal(byPath(none.roots).get("data").dirs.some((d) => d.name === "elsewhere"), false);
    const capped = scanDataLayout(root, ["api/app.py"], { maxEntries: 6 });
    assert.equal(capped.truncated, true);
    assert.ok(byPath(capped.roots).size >= 1 && [...byPath(capped.roots).values()].some((d) => d.partly), "the folders it stopped in say so");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("read again at most every ten seconds", () => {
  const root = project();
  try {
    const a = dataLayoutNow(root, ["api/app.py"], 10_000, 1000);
    assert.equal(dataLayoutNow(root, ["api/app.py"], 10_000, 5000), a, "within the window: the same reading");
    assert.notEqual(dataLayoutNow(root, ["api/app.py"], 10_000, 12_000), a, "after it: read again");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
