// The navigate push (2026-10-26, /vibegraph-control), against the built
// server: POST /vg-navigate reaches every open WebSocket client as a
// `navigate` message; the route refuses what /mcp refuses (another web page,
// a body that is not JSON) plus a body over 4 KB, a malformed target and a
// thread the project does not have; the CLI's `show` and the MCP tool
// `vibegraph_show` take the same road. Needs `npm run build`.
//
//   npm run test:navigate
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import WebSocket from "ws";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const PORT = 4391;
const URL_ = `http://127.0.0.1:${PORT}`;
let tmp, root, server, ws, cache;
const got = [];
const post = (body, headers = {}) => fetch(`${URL_}/vg-navigate`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const cli = (args) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args], { encoding: "utf-8", timeout: 120000, env: { ...process.env, PORT: String(PORT), VG_CACHE_DIR: cache } });
const waitFor = async (f, ms = 20000) => { const until = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > until) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 200)); } };

before(async () => {
  assert.ok(existsSync("dist/server.js"), "run `npm run build` first");
  tmp = mkdtempSync(join(tmpdir(), "vg-nav-"));
  root = join(tmp, "p");
  cache = join(tmp, "cache");
  cpSync("test/fixtures/system/views_demo", root, { recursive: true });
  server = spawn(process.execPath, ["dist/server.js", root], { env: { ...process.env, PORT: String(PORT), VG_WELCOME: "off" }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((ok, no) => {
    server.stdout.on("data", (d) => { if (d.toString().includes("VibeGraph is running!")) ok(); });
    server.on("exit", (c) => no(new Error(`server exited (${c})`)));
    setTimeout(() => no(new Error("server boot timeout")), 30000);
  });
  ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  ws.on("message", (m) => { try { const x = JSON.parse(String(m)); if (x.type === "navigate") got.push(x.payload); } catch { /* not JSON */ } });
  await new Promise((ok) => ws.on("open", ok));
});
after(() => { ws?.close(); server?.kill("SIGKILL"); rmSync(tmp, { recursive: true, force: true }); });

test("a POST reaches every open tab as a navigate message", async () => {
  const r = await post({ target: { go: "sheet", id: "plan" } });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.delivered, 1);
  assert.equal(body.deepLink, `${URL_}/#go=sheet&id=plan`);
  await waitFor(() => got.find((t) => t.go === "sheet" && t.id === "plan"));
});

test("the route refuses another page, a non-JSON or oversized body, a malformed target, an unknown thread", async () => {
  assert.equal((await post({ target: { go: "sheet", id: "plan" } }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("go=plan", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await post(JSON.stringify({ target: { go: "file", path: "x".repeat(5000) } }))).status, 413);
  assert.equal((await post({ target: { go: "map", lens: "sideways" } })).status, 400);
  assert.equal((await post("{not json")).status, 400);
  const nf = await waitFor(async () => { const r = await post({ target: { go: "thread", id: "no-such-thread" } }); return r.status === 404 ? r : null; });
  assert.match((await nf.json()).error, /no thread no-such-thread/);
  assert.equal((await fetch(`${URL_}/vg-navigate`)).status, 405);
});

test("the CLI's show and the MCP tool take the same road", async () => {
  const r = cli(["show", "rules", root, "--json"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.delivered, 1);
  assert.equal(j.url, URL_);
  await waitFor(() => got.find((t) => t.go === "sheet" && t.id === "rules"));
  assert.equal(cli(["show", "nowhere", root]).status, 2);
  // the MCP tool, over the real wire
  const MCP = `${URL_}/mcp`;
  let sid = null, id = 1;
  const rpc = async (method, params) => {
    const res = await fetch(MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(sid ? { "mcp-session-id": sid } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: id++, method, params }) });
    sid ??= res.headers.get("mcp-session-id");
    const lines = (await res.text()).split("\n").filter((l) => l.startsWith("data: "));
    return JSON.parse(lines.at(-1).slice(6));
  };
  await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "nav-test", version: "0" } });
  await fetch(MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "mcp-session-id": sid }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  const shown = await rpc("tools/call", { name: "vibegraph_show", arguments: { target: "map:flows" } });
  assert.match(shown.result.content[0].text, /^Showing the map \(flows lens\) in 1 open tab/);
  await waitFor(() => got.find((t) => t.go === "map" && t.lens === "flows"));
  const bad = await rpc("tools/call", { name: "vibegraph_show", arguments: { target: "sideways" } });
  assert.equal(bad.result.isError, true);
});
