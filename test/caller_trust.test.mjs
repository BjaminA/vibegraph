// Who calls it (2026-10-23, src/shared/caller_trust.ts, from a field review of
// an MCP server: the arguments a language model writes for a tool were never a
// source, because the handler's parameters were destructured and the sources
// were a fixed list of framework patterns). The fixture has one of each kind
// of caller in TypeScript and Python, and three that must not count.
//
//   npm run test:caller-trust
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { computeDataflow, paramNames, formatDataflowMd } from "../src/server/dataflow.ts";
import { computeReachability } from "../src/server/reachability.ts";
import { CALLER_ROWS, entryRow, callbackRowsFor } from "../src/shared/caller_trust.ts";

const ROOT = "test/fixtures/trust/callers_demo";
let env, report, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-trust-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  report = computeDataflow(env);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const at = (file, line) => report.findings.find((f) => f.sink.file === file && f.sink.line === line);

test("a parameter's names: plain, typed, destructured, nested, renamed, defaulted", () => {
  assert.deepEqual(paramNames("{ sql, limit }", "jsts"), ["sql", "limit"]);
  assert.deepEqual(paramNames("{ pattern }: { pattern: string; flags?: string }", "jsts"), ["pattern"]);
  assert.deepEqual(paramNames("{ body: { cmd }, query: q, n = cond ? 1 : 2 }", "jsts"), ["cmd", "q", "n"]);
  assert.deepEqual(paramNames("[first, , third]", "jsts"), ["first", "third"]);
  assert.deepEqual(paramNames("req: Request", "jsts"), ["req"]);
  assert.deepEqual(paramNames("**kwargs", "python"), ["kwargs"]);
});

test("every row says who calls, whether to trust them, and where that is documented", () => {
  for (const r of CALLER_ROWS) {
    assert.ok(r.caller && r.why && r.input && r.source, r.id);
    assert.ok(["untrusted", "operator", "trusted"].includes(r.trust), r.id);
  }
  assert.equal(entryRow({ kind: "route", framework: "mcp" }).id, "mcp-tool", "the specific row before the generic route");
  assert.equal(entryRow({ kind: "route", framework: "worker", metadata: { handler: "scheduled" } }).trust, "trusted");
  assert.equal(entryRow({ kind: "test", framework: "vitest" }), null);
  assert.deepEqual(callbackRowsFor("socket.on", '"message"', new Set(["ws"])).map((r) => r.id), ["websocket-message"]);
  assert.deepEqual(callbackRowsFor("socket.on", '"message"', new Set(["node:events"])), [], "evidence-gated: the module must be imported");
  assert.deepEqual(callbackRowsFor("cache.get", "key", new Set(["express"])), [], "a route needs a path");
});

test("a model's tool arguments, in both languages and both spellings, reach their sinks", () => {
  for (const [file, line, kind] of [["mcp/server.ts", 10, "sql"], ["mcp/server.ts", 16, "command"], ["agent/tools.ts", 9, "sql"], ["agent/tools.ts", 14, "command"], ["py/tools.py", 16, "sql"]]) {
    const f = at(file, line);
    assert.ok(f, `${file}:${line}`);
    assert.equal(f.kind, kind);
    assert.equal(f.severity, "high");
    assert.match(f.source.caller, /^a language model/, `${file}:${line}`);
  }
  assert.match(at("mcp/server.ts", 10).source.what, /^tool input `sql` of mcp\/server\.ts:run_sql$/);
  assert.match(at("agent/tools.ts", 9).source.what, /^tool input `orderId` of the callback registered by `tool\(…\)`/);
});

test("a socket's message, an inline route, a queue's message, a task and a Worker's request are sources", () => {
  assert.equal(at("live/socket.ts", 9).source.caller, "a WebSocket peer");
  assert.equal(at("web/inline.ts", 11).source.caller, "a network client");
  assert.match(at("web/inline.ts", 11).source.what, /^request parameter `req` of the callback registered by `app\.get\("\/ping"\)`/);
  assert.equal(at("jobs/consumer.ts", 9).source.caller, "whoever can publish to the queue");
  assert.equal(at("py/tools.py", 21).source.caller, "whoever can send tasks to the broker");
  assert.equal(at("edge/worker.ts", 8).source.caller, "a network client");
  assert.equal(at("py/tools.py", 28).source.trust, "operator", "argparse is the command line");
});

test("not sources: an in-process event, a Map's get, a scheduler's tick", () => {
  assert.equal(report.findings.find((f) => f.sink.file === "live/local_events.ts"), undefined);
  assert.equal(at("edge/worker.ts", 11), undefined, "the cron tick is the platform's own");
  assert.equal(report.findings.length, 11);
});

test("the report names each caller; a callback the builder minted is not dead code", () => {
  const md = formatDataflowMd(report);
  assert.match(md, /sent by a language model/);
  assert.match(md, /sent by whoever runs the command \(trusted while only a person runs it\)/);
  const reach = computeReachability(env);
  const execute = reach.unreached.find((u) => u.file === "agent/tools.ts" && u.name === "execute");
  assert.ok(!execute || execute.reason === "framework-callback", JSON.stringify(execute));
});
