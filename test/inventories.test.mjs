// Inventories that use the record beside the call (2026-10-28, from a field
// review: the services list found 4 of a project's dozen services, and the host
// report pinned another process's listener on a server by its port alone).
// Fixture test/fixtures/trust/services_demo (its README says what each file is
// for); the host cases are synthetic observations.
//
//   npm run test:inventories
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildServiceInventory } from "../src/server/service_inventory.ts";
import { httpFunnels } from "../src/server/service_hosts.ts";
import { compareHost } from "../src/server/host_observed.ts";

const ROOT = "test/fixtures/trust/services_demo";
let env, inv, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-inv-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  inv = buildServiceInventory(env, buildStackIndex(env, ROOT), ROOT);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const service = (name) => inv.services.find((s) => s.name === name);

test("a call to the project's own HTTP funnel is a request, its URL followed through a local and a constant", () => {
  assert.equal(httpFunnels(env.files).get("fetchWithKey"), 0);
  const s = service("api.charities.example.org");
  assert.ok(s, inv.services.map((x) => x.name).join(", "));
  assert.deepEqual(s.via, ["fetchWithKey"]);
  assert.deepEqual(s.files, ["jobs/lookup.ts"]);
});

test("a constant another module exports, an injected fetch, and a shell's curl", () => {
  assert.deepEqual(service("api.register.example.org")?.files, ["jobs/register.ts"], "REGISTER_BASE from lib/endpoints.ts");
  assert.deepEqual(service("search.example.net")?.files, ["lib/search.ts"], "fetchImpl = fetch");
  assert.deepEqual(service("docs.example.com")?.files, ["scripts/doc.sh"]);
});

test("a test's own helper is not a funnel, however many tests import it", () => {
  const stack = buildStackIndex(env, ROOT);
  assert.equal(stack.tools.find((t) => t.origin === "project" && (t.home ?? "").includes("__tests__")), undefined);
  assert.ok(stack.tools.some((t) => t.tool === "pg"), "pg itself is still a tool the project uses");
});

// a code listener as listeners.ts makes it: loopback by its configuration
const server = { file: "mcp/src/http.ts", line: 10, framework: "express", exposure: "loopback", host: { values: [{ value: "127.0.0.1", from: ".env.example" }], names: [] }, port: { values: [{ value: "3001", from: "the code" }], names: [] }, routes: [], guarded: "none", middleware: [], cors: "none", mcpTransport: false, reaches: [] };
const obs = (listeners, processes, tools = ["ss", "pm2"]) => ({ at: "2026-10-28T00:00:00Z", listeners, processes, sources: tools.map((tool) => ({ tool, ok: true })) });

test("a live listener is the server's only when its process is", () => {
  const other = compareHost(obs([{ host: "*", port: 3001, process: "node", pid: 100 }], [{ name: "root-api", manager: "pm2", status: "online", script: "/srv/app/server/index.js", pid: 100 }]), [server], []);
  assert.equal(other.filter((f) => f.kind === "wider-than-configured").length, 0, "another app holds the port");
  const unknown = compareHost(obs([{ host: "*", port: 3001, process: "node", pid: 200 }], []), [server], []);
  assert.equal(unknown[0].severity, "review");
  assert.match(unknown[0].title, /which process it is could not be read/);
  const mine = compareHost(obs([{ host: "*", port: 3001, pid: 300 }], [{ name: "mcp-http", manager: "pm2", status: "online", script: "/srv/app/mcp/build/http.js", pid: 300 }]), [server], [{ name: "mcp-http", file: "ecosystem.config.cjs", line: 3, how: "an ecosystem app" }]);
  assert.equal(mine[0].severity, "high");
  assert.match(mine[0].evidence.join("\n"), /its process: pm2 mcp-http runs \/srv\/app\/mcp\/build\/http\.js/);
  const stopped = compareHost(obs([{ host: "*", port: 3001, pid: 400 }], [{ name: "mcp-http", manager: "pm2", status: "stopped", script: "/srv/app/mcp/build/http.js" }]), [server], []);
  assert.equal(stopped.filter((f) => f.kind === "wider-than-configured").length, 0, "its own process is stopped: the port is someone else's");
});

test("a stated primary path that starts at a process nothing here runs is drift", () => {
  const stated = { primaryPath: ["mcp/src/http.ts:main"], fileOf: (id) => id.split(":")[0] };
  const f = compareHost(obs([], [{ name: "web", manager: "pm2", status: "online", script: "/srv/app/web/server.js", pid: 1 }]), [server], [], undefined, stated);
  const drift = f.find((x) => x.kind === "stated-path-stale");
  // 2026-10-29: every entry on the path is checked, so it "runs through" one
  assert.match(drift.title, /^the stated primary path runs through mcp\/src\/http\.ts:main, which is not running on this host$/);
  const running = compareHost(obs([], [{ name: "mcp-http", manager: "pm2", status: "online", script: "/srv/app/mcp/build/http.js", pid: 2 }]), [server], [], undefined, stated);
  assert.equal(running.find((x) => x.kind === "stated-path-stale"), undefined);
  const unread = compareHost(obs([], [], ["ss"]), [server], [], undefined, stated);
  assert.equal(unread.find((x) => x.kind === "stated-path-stale"), undefined, "no process manager read: nothing is said");
});
