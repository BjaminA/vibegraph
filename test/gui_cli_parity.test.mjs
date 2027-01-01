// The viewer and the CLI draw one map (2026-11-13). Twice a field report found
// the viewer's architecture thinner than the CLI's export of the same project
// (5 zone edges against 55; then no links out of any process that reaches a
// store through a shared module), and nothing compared the two. This boots the
// built server, takes the envelope it sends, and holds its threads and its map
// to the CLI's pipeline on the same tree.
//
//   npm run build && npm run test:gui-cli-parity
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";

const ROOT = path.join(import.meta.dirname, "..");
const PORT = 4398;
const cache = fs.mkdtempSync(path.join(os.tmpdir(), "vg-parity-cache-"));
const copies = [];
after(() => { fs.rmSync(cache, { recursive: true, force: true }); for (const c of copies) fs.rmSync(c, { recursive: true, force: true }); });

/** the first whole envelope the server sends after its full pass */
async function viewerEnvelope(dir) {
  const server = spawn("node", [path.join(ROOT, "dist", "server.js"), dir], {
    env: { ...process.env, PORT: String(PORT), PYTHONPATH: path.join(ROOT, ".pydeps"), VG_CACHE_DIR: cache, VG_NO_CACHE: "1" },
    cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on("data", (d) => { if (d.toString().includes("VibeGraph is running!")) resolve(); });
      server.on("exit", (c) => reject(new Error(`server exited early (${c})`)));
      setTimeout(() => reject(new Error("server boot timeout")), 30_000);
    });
    const ws = new WebSocket(`ws://localhost:${PORT}`);
    const env = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no envelope with a map")), 60_000);
      ws.on("message", (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === "project-update" && m.payload?.architecture && m.payload.threads?.length) { clearTimeout(timer); resolve(m.payload); }
      });
      ws.on("error", reject);
    });
    ws.close();
    return env;
  } finally { server.kill(); }
}

const cliOf = (dir) => {
  const env = buildPolyglotEnvelope(dir, { skipSystem: true }).envelope;
  return { env, model: archModelForEnvelope(env, buildStackIndex(env, dir), buildCrossingIndex(env), dir, undefined, { applyStore: false }) };
};
const reached = (threads) => Object.fromEntries(threads.map((t) => [t.entryPointId, [...(t.filesReached ?? [])].sort()]));
const edgeIds = (m) => m.edges.map((e) => e.id).sort();
const nodeIds = (m) => m.nodes.map((n) => n.id).sort();

async function sameAsTheCli(fx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-parity-"));
  copies.push(dir);
  fs.cpSync(path.join(ROOT, fx), dir, { recursive: true });
  const gui = await viewerEnvelope(dir);
  const cli = cliOf(dir);
  assert.deepEqual(reached(gui.threads), reached(cli.env.threads), "every thread reaches the same files");
  assert.deepEqual(nodeIds(gui.architecture), nodeIds(cli.model), "the same boxes");
  assert.deepEqual(edgeIds(gui.architecture), edgeIds(cli.model), "the same links");
  assert.ok(gui.architecture.edges.some((e) => String(e.to).startsWith("zone:")), "a fixture with data links to lose");
}

// Two top-level calls with literal names: `vibegraph affected` finds a test
// file by those, and it named no command for this file while they sat in a loop.
test("test/fixtures/data/databases_demo: the viewer's threads and map are the CLI's", () => sameAsTheCli("test/fixtures/data/databases_demo"));
test("test/fixtures/declared/broker_ts: the viewer's threads and map are the CLI's", () => sameAsTheCli("test/fixtures/declared/broker_ts"));
