// What a project broadcast sends (src/server/envelope_send.ts): the whole
// envelope while the files, threads or facts moved, else only the stated parts
// whose content changed. 2026-10-26, from field use: each GUI plan decision
// re-sent every file's IR, 83 to 154 s per Agree on a large project.
//
//   npm run test:envelope-send
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EnvelopeSender, STORE_KEYS, memoRelative } from "../src/server/envelope_send.ts";

test("a patch only while the heavy parts are the same objects, carrying only what changed", () => {
  const a = { nodes: [1], edges: [] };
  const b = { nodes: [2], edges: [] };
  const threads = [{ id: "t" }];
  const derived = [threads, { tools: [] }];
  const s = new EnvelopeSender();
  assert.equal(s.patch({ "/p/a.py": a }, derived, {}), null, "nothing sent yet: the whole envelope");
  s.sentFull({ "/p/a.py": a, "/p/b.py": b }, derived, { systemPlan: { rev: 1 }, constraints: [{ id: "c1" }] });
  // a decision: the plan moved, the rules did not
  const p = s.patch({ "/p/a.py": a, "/p/b.py": b }, derived, { systemPlan: { rev: 2 }, constraints: [{ id: "c1" }] });
  assert.deepEqual(p, { systemPlan: { rev: 2 } });
  // a store that went away is sent as null; one unchanged since the last patch is not re-sent
  assert.deepEqual(s.patch({ "/p/a.py": a, "/p/b.py": b }, derived, { systemPlan: { rev: 2 } }), { constraints: null });
  assert.deepEqual(s.patch({ "/p/a.py": a, "/p/b.py": b }, derived, { systemPlan: { rev: 2 } }), {}, "nothing moved: an empty patch still tells tabs to re-ask");
  // a re-parsed file, a file gone, new threads: the whole envelope again
  assert.equal(s.patch({ "/p/a.py": { ...a }, "/p/b.py": b }, derived, {}), null);
  assert.equal(s.patch({ "/p/a.py": a }, derived, {}), null);
  assert.equal(s.patch({ "/p/a.py": a, "/p/b.py": b }, [[...threads], derived[1]], {}), null);
  assert.deepEqual([...STORE_KEYS], ["systemPlan", "buildPlan", "workRun", "constraints", "architecture", "observations"]);
});

test("after a pass, a delta: the files and threads that are not what the page holds; applied, the whole again", async () => {
  const { applyEnvelopeDelta } = await import("../src/shared/envelope_delta.ts");
  const a = { nodes: [1] }, b = { nodes: [2] }, c = { nodes: [3] }, k = { nodes: [4] }, m = { nodes: [5] }, n = { nodes: [6] };
  const t1 = { entryPointId: "a.py:main", nodes: [] }, t2 = { entryPointId: "b.py:run", nodes: [] };
  const s = new EnvelopeSender();
  assert.equal(s.delta({ "a.py": a }, [t1]), null, "nothing held yet: the whole");
  const held = { "a.py": a, "b.py": b, "k.py": k, "m.py": m, "n.py": n };
  s.sentFull({}, [], {}, { files: held, threads: [t1, t2] });
  const b2 = { nodes: [2, 2] }, t2b = { entryPointId: "b.py:run", nodes: [1] };
  const d = s.delta({ ...held, "b.py": b2, "c.py": c }, [t2b, t1]);
  assert.deepEqual(Object.keys(d.filesChanged), ["b.py", "c.py"]);
  assert.deepEqual(d.filesRemoved, []);
  assert.deepEqual(d.threadOrder, ["b.py:run", "a.py:main"]);
  assert.deepEqual(d.threadsChanged, [t2b]);
  const whole = applyEnvelopeDelta({ files: held, threads: [t1, t2] }, d);
  assert.deepEqual(whole, { files: { ...held, "b.py": b2, "c.py": c }, threads: [t2b, t1] });
  assert.equal(applyEnvelopeDelta(null, d), null, "nothing held: ask for the whole");
  assert.equal(applyEnvelopeDelta({ files: {}, threads: [] }, { ...d, threadsChanged: [] }), null, "a thread neither held nor sent");
  // most files moved, or threads that cannot be named: the whole is the better send
  assert.equal(s.delta({ "x.py": {}, "y.py": {}, "z.py": {} }, [t1]), null);
  assert.equal(s.delta(held, [{ nodes: [] }]), null);
  const { "b.py": _gone, ...rest } = held;
  assert.deepEqual(s.delta(rest, [t1]).filesRemoved, ["b.py"]);
});

test("a pass that re-links every file into new objects sends only the files whose content moved", () => {
  // 2026-10-26, measured on a 726-file project: after a one-file edit the
  // linker handed back a new object for every file, so a delta by identity
  // called them all changed and the whole 127.7 MB went again
  const ir = (n) => ({ nodes: [{ id: `module/f${n}.fn` }], edges: [] });
  const files = Object.fromEntries([1, 2, 3, 4].map((n) => [`f${n}.py`, ir(n)]));
  const t1 = { entryPointId: "f1.py:main", nodes: [{ id: "s" }] };
  const s = new EnvelopeSender();
  s.sentFull({}, [], {}, { files, threads: [t1] });
  const relinked = Object.fromEntries([1, 2, 3, 4].map((n) => [`f${n}.py`, ir(n)]));
  relinked["f3.py"].nodes.push({ id: "module/added.fn" });
  const d = s.delta(relinked, [{ entryPointId: "f1.py:main", nodes: [{ id: "s" }] }]);
  assert.ok(d, "a delta, not the whole");
  assert.deepEqual(Object.keys(d.filesChanged), ["f3.py"]);
  assert.deepEqual(d.threadsChanged, [], "a thread re-extracted the same is not sent");
});

test("the relative copy of a file's IR is made once per IR object", () => {
  const memo = new WeakMap();
  let made = 0;
  const make = (ir) => { made++; return { ...ir, edges: ir.edges.map((e) => ({ ...e, rel: true })) }; };
  const ir = { nodes: [{ id: "n" }], edges: [{ targetFile: "/abs" }] };
  const first = memoRelative(memo, ir, make);
  assert.equal(memoRelative(memo, ir, make), first);
  assert.equal(made, 1);
  ir.edges.push({ targetFile: "/abs2" });
  assert.notEqual(memoRelative(memo, ir, make), first, "an edge added in place is seen");
  assert.equal(made, 2);
  assert.equal(memoRelative(memo, { ...ir }, make) === first, false, "a replaced entry is a new copy");
});

test("the next start: the last full message, then the last patch over it; a full message written after drops the patch", async () => {
  const home = mkdtempSync(join(tmpdir(), "vg-patch-home-"));
  const root = mkdtempSync(join(tmpdir(), "vg-patch-"));
  const prev = process.env.VG_CACHE_DIR;
  process.env.VG_CACHE_DIR = home;
  try {
    const { readLastPatch, writeLastPatch, writeLastMessage, lastPatchPath } = await import("../src/server/pipeline_cache.ts");
    writeLastPatch(root, '{"type":"project-patch","payload":{"systemPlan":null}}');
    assert.match(readLastPatch(root), /project-patch/);
    // a full envelope written after the patch carries it: the patch goes
    const old = Date.now() / 1000 - 60;
    utimesSync(lastPatchPath(root), old, old);
    writeLastMessage(root, '{"type":"project-update","payload":{}}');
    for (let i = 0; i < 50 && existsSync(lastPatchPath(root)); i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(readLastPatch(root), null);
  } finally {
    if (prev === undefined) delete process.env.VG_CACHE_DIR; else process.env.VG_CACHE_DIR = prev;
    rmSync(home, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});
