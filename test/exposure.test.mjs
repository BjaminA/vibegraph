// Who can reach each server, and what guards it (2026-10-23,
// src/server/listeners.ts + exposure.ts, from a field review: an MCP server's
// HTTP transport defaulted to every interface with CORS open and no
// authentication, while VibeGraph recorded only that the process listens).
// Fixture test/fixtures/trust/exposure_demo: one server of each case.
//
//   npm run test:exposure
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { exposureReport, formatExposureMd, statedGuards } from "../src/server/exposure.ts";
import { resolveBindings } from "../src/shared/bindings.ts";
import { readEnvDeclarations } from "../src/server/env_declarations.ts";
import { runExposure } from "../scripts/cli/exposure.mjs";

const ROOT = "test/fixtures/trust/exposure_demo";
let env, report, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-exposure-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  report = exposureReport(env, { bindings: resolveBindings(env.files, readEnvDeclarations(ROOT)) });
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const server = (file) => report.listeners.find((l) => l.file === file);
const finding = (file) => report.findings.find((f) => f.file === file);

test("where each server binds: the call's host, its configuration's values, or the framework's default", () => {
  assert.equal(server("api/local.ts").exposure, "loopback");
  assert.equal(server("api/guarded.ts").exposure, "all-interfaces", "listen(port) with no host: Node binds every interface");
  assert.match(server("api/guarded.ts").host.values[0].from, /express's default when no host is given/);
  assert.equal(server("py/app.py").exposure, "all-interfaces", "app.run(host=\"0.0.0.0\"): a keyword read off argKeys");
  const mcp = server("mcp/http.ts");
  assert.equal(mcp.exposure, "depends", "the code's default and the deploy's .env disagree");
  assert.deepEqual(mcp.host.values.map((v) => v.value).sort(), ["0.0.0.0", "127.0.0.1"]);
  assert.deepEqual(mcp.port.values.map((v) => v.value), ["3542"]);
});

test("what guards each route: mounted first, in the handler list, called in the body, or a decorator", () => {
  assert.equal(server("api/guarded.ts").guarded, "all");
  const partial = server("api/partial.ts");
  // 2026-10-29: `/admin/flush` refuses with 403 when `checkCaller` fails: a gate by
  // what it does, with no rule stated (it used to need one naming the gate)
  assert.deepEqual(partial.routes.map((r) => [r.path, r.guarded]), [["/status", false], ["/admin/restart", true], ["/admin/flush", true]]);
  assert.match(partial.routes.find((r) => r.path === "/admin/flush").by, /^checkCaller \(by what it does: the handler refuses with 401\/403/);
  assert.deepEqual(server("py/app.py").routes.map((r) => [r.method, r.path, r.guarded]), [["GET", "/report", true], ["POST", "/purge", false]]);
  assert.equal(server("mcp/http.ts").cors, "any-origin");
  assert.equal(server("mcp/http.ts").mcpTransport, true);
  assert.deepEqual(server("api/partial.ts").reaches, ["subprocess"]);
});

test("one check: exposed beyond loopback, privileged, unguarded", () => {
  assert.equal(finding("mcp/http.ts").severity, "high");
  assert.match(finding("mcp/http.ts").why.join("\n"), /CORS is open to any origin/);
  assert.equal(finding("api/partial.ts").severity, "review", "some routes are guarded");
  assert.equal(finding("py/app.py").severity, "review");
  assert.equal(finding("api/guarded.ts"), undefined);
  assert.equal(finding("api/local.ts"), undefined, "loopback");
  assert.match(formatExposureMd(report), /## Exposed, privileged and not guarded \(3\)/);
});

test("the project's own gate counts once a rule names it", () => {
  const guards = statedGuards([{ check: { rule: "calls-through", target: "*.execSync", through: "auth.checkCaller" } }], [{ status: "ratified", operations: [{ name: "Server.requireBearerAuth", guards: ["auth"] }] }]);
  assert.deepEqual(guards.sort(), ["checkCaller", "requireBearerAuth"]);
  const r = exposureReport(env, { bindings: resolveBindings(env.files, readEnvDeclarations(ROOT)), guards });
  assert.equal(r.listeners.find((l) => l.file === "api/partial.ts").routes.find((x) => x.path === "/admin/flush").guarded, true);
});

test("the CLI exits 1 on a high finding", () => {
  const r = runExposure([ROOT]);
  assert.equal(r.exitCode, 1);
  assert.match(r.text, /mcp\/http\.ts:21/);
});
