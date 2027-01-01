/**
 * The Explain page over MCP (2026-12-08, PLAN-M-EXPLAIN E8). The census before
 * E1 found no overview tool on MCP, only one node's explanation. Boots
 * dist/server.js on a copy of test/fixtures/explain/explain_demo. Pinned:
 * vibegraph_explain_project answers the same nine sections as the CLI, with a
 * line's kind and source; a subsystem narrows it; an unknown one names the
 * real ones as an error.
 *
 * Boot: node --test test/mcp_explain_project.test.mjs   (needs dist/ built)
 */
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4336;
const MCP = `http://localhost:${PORT}/mcp`;
let serverProc = null, tmpDir = null, sessionId = null, nextId = 1;

function sseJson(text) {
  const lines = text.split("\n").filter((l) => l.startsWith("data: "));
  assert.ok(lines.length > 0, `no SSE data frame: ${text.slice(0, 200)}`);
  return JSON.parse(lines[lines.length - 1].slice("data: ".length));
}
async function rpc(method, params) {
  const res = await fetch(MCP, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(sessionId ? { "mcp-session-id": sessionId } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  if (!sessionId) sessionId = res.headers.get("mcp-session-id");
  return sseJson(await res.text());
}
async function tool(name, args) {
  const r = await rpc("tools/call", { name, arguments: args });
  return { isError: !!r.result?.isError, text: r.result?.content?.[0]?.text ?? "" };
}
async function until(fn, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 400)); }
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-mcp-explain-"));
  const proj = path.join(tmpDir, "p");
  fs.cpSync(path.join(ROOT, "test/fixtures/explain/explain_demo"), proj, { recursive: true });
  serverProc = spawn("node", [path.join(ROOT, "dist", "server.js"), proj], { env: { ...process.env, PORT: String(PORT) }, cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((resolve, reject) => {
    serverProc.stdout.on("data", (d) => { if (d.toString().includes("VibeGraph is running!")) resolve(); });
    serverProc.on("exit", (c) => reject(new Error(`server exited early (${c})`)));
    setTimeout(() => reject(new Error("server boot timeout")), 30_000);
  });
  const init = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "mcp-explain-test", version: "0.0.1" } });
  assert.equal(init.result.serverInfo.name, "vibegraph");
  await fetch(MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "mcp-session-id": sessionId }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
});
after(() => { serverProc?.kill(); if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true }); });

test("vibegraph_explain_project: nine sections, each line with its kind; a subsystem narrows it", async () => {
  const page = await until(async () => { const r = await tool("vibegraph_explain_project", {}); return r.isError ? null : r.text; });
  assert.ok(page, "the page is ready once the map is built");
  for (const [n, t] of [[1, "What it is for"], [2, "The system map"], [3, "Where each part runs"], [4, "The subsystems"], [5, "Schedules"], [6, "Model calls"], [7, "Who decides what"], [8, "Live state"], [9, "What is planned"]]) {
    assert.match(page, new RegExp(`^## ${n}\\. ${t}$`, "m"));
  }
  assert.match(page, /^- interpret: reply forced through one tool `set_map_filters`.* — DERIVED · web\/worker\.js:6$/m);
  assert.match(page, /^No observations recorded: nothing here says what is running now\.$/m);
  const app = await tool("vibegraph_explain_project", { subsystem: "app" });
  assert.equal(app.isError, false);
  assert.match(app.text, /^# How p · app\/ is set up$/m);
  assert.doesNotMatch(app.text, /web\/worker\.js:6/);
  const bad = await tool("vibegraph_explain_project", { subsystem: "nowhere" });
  assert.equal(bad.isError, true);
  assert.equal(bad.text, "no subsystem nowhere: the subsystems are app/, deploy/, web/");
});

// 2026-12-09 (a field review): the map over MCP was the whole model or nothing,
// and never showed the plan. `compact` and `plan` are the two options it asked for.
test("vibegraph_architecture: compact is the boxes and lines in words; plan draws the open plan, or says there is none", async () => {
  const full = await until(async () => { const r = await tool("vibegraph_architecture", {}); return r.isError ? null : r.text; });
  const compact = await tool("vibegraph_architecture", { compact: true });
  assert.equal(compact.isError, false);
  const c = JSON.parse(compact.text);
  assert.ok(c.edges.length > 0 && c.edges.every((e) => e.from && e.to && !("refs" in e)));
  assert.ok(c.edges.some((e) => (e.channels ?? []).some((l) => /^protection: TLS/.test(l))));
  assert.ok(compact.text.length < full.length / 2, `${compact.text.length} vs ${full.length}`);
  const none = JSON.parse((await tool("vibegraph_architecture", { compact: true, plan: true })).text);
  assert.match(none.planNote, /no plan/);
  const proj = path.join(tmpDir, "p");
  fs.mkdirSync(path.join(proj, ".vibegraph"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "test/fixtures/plan/map_demo/.vibegraph/plan.json"), path.join(proj, ".vibegraph/plan.json"));
  const planned = JSON.parse((await tool("vibegraph_architecture", { compact: true, plan: true })).text);
  assert.match(planned.planNote, /^the plan \(revision \d+\) on the map/);
  assert.ok(planned.nodes.some((n) => n.source === "planned") || planned.edges.some((e) => e.source === "planned"), "the plan is on the map");
});
