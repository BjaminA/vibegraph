// The viewer and slim test threads (2026-11-19, bench h021), against the built
// server on the fleet example, test threads slim (the default): the envelope
// it sends holds every test thread as its reach only and every other thread
// whole, and the on-demand path the page uses when a person opens a test
// (`extract-thread` with the slim thread's own seed) answers with the WHOLE
// thread: calls, externals and edges. Needs `npm run build`.
//
//   npm run test:slim-viewer
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import WebSocket from "ws";
import { isSlimThread } from "../src/shared/stack_called.ts";

const PORT = 4393;
let tmp, server, ws, envelope;
const updates = [];
const waitFor = async (f, ms = 60000) => { const until = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > until) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 100)); } };

before(async () => {
  assert.ok(existsSync("dist/server.js"), "run `npm run build` first");
  tmp = mkdtempSync(join(tmpdir(), "vg-slimview-"));
  const root = join(tmp, "p");
  cpSync("examples/fleet-telemetry", root, { recursive: true });
  server = spawn(process.execPath, ["dist/server.js", root], {
    env: { ...process.env, PORT: String(PORT), VG_WELCOME: "off", VG_TEST_THREADS: "", VG_CACHE_DIR: join(tmp, "cache") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((ok, no) => {
    server.stdout.on("data", (d) => { if (d.toString().includes("VibeGraph is running!")) ok(); });
    server.on("exit", (c) => no(new Error(`server exited (${c})`)));
    setTimeout(() => no(new Error("server boot timeout")), 60000);
  });
  ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  ws.on("message", (m) => {
    let x; try { x = JSON.parse(String(m)); } catch { return; }
    if (x.type === "project-update" && Array.isArray(x.payload?.threads) && x.payload.threads.length) envelope = x.payload;
    if (x.type === "thread-update" || x.type === "thread-error") updates.push(x);
  });
  await new Promise((ok) => ws.on("open", ok));
  await waitFor(() => envelope);
});
after(() => { ws?.close(); server?.kill("SIGKILL"); rmSync(tmp, { recursive: true, force: true }); });

test("the viewer's envelope holds tests as their reach only and every other thread whole", () => {
  const tests = new Set(envelope.entryPoints.filter((e) => e.kind === "test").map((e) => e.id));
  assert.ok(tests.size >= 10, `test entry points (${tests.size})`);
  for (const t of envelope.threads) {
    assert.equal(isSlimThread(t), tests.has(t.entryPointId), t.entryPointId);
    if (t.slim) { assert.deepEqual(t.edges, []); assert.ok(t.filesReached.length > 0); }
  }
  assert.ok(envelope.threads.some((t) => !t.slim && t.edges.length > 0));
});

test("opening a test asks for its whole thread, and the server answers with one", async () => {
  // a test that reaches project code (more than its own seed)
  const slim = envelope.threads.filter((t) => t.slim).sort((a, b) => b.nodes.length - a.nodes.length)[0];
  assert.ok(slim.nodes.length > 1, "it reaches a step");
  ws.send(JSON.stringify({ type: "extract-thread", payload: { filePath: slim.seed.file, irNodeId: slim.seed.irNodeId } }));
  const got = await waitFor(() => updates.shift());
  assert.equal(got.type, "thread-update", JSON.stringify(got.payload).slice(0, 300));
  const full = got.payload.thread;
  assert.equal(isSlimThread(full), false);
  assert.equal(full.seed.irNodeId, slim.seed.irNodeId);
  assert.ok(full.edges.length > 0, "edges are back");
  assert.ok(full.nodes.every((n) => typeof n.label === "string"), "labels are back");
  // the slim thread's steps are the whole thread's steps. This also pins the
  // on-demand path's file map: re-keyed without each edge's targetFile, every
  // cross-file call came back as an external and no step at all.
  const steps = (t) => t.nodes.filter((n) => n.kind === "step").map((n) => n.id).sort();
  assert.deepEqual(steps(slim), steps(full));
});
