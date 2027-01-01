// Dispatch with a known shape (2026-10-23, src/server/tool_dispatch.ts, from a
// field review: the only "a thread calls an MCP tool" hop on a real codebase
// was a unit test naming a tool literally; the model-chosen calls and the
// presets whose tool came from a config were unlinked). Fixture
// test/fixtures/trust/dispatch_demo: a server whose tools live in a module it
// imports, started by its clients through a stdio transport naming its build.
//
//   npm run test:tool-dispatch
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { sourceOf, nameExpr, propertyValues } from "../src/server/tool_dispatch.ts";

const ROOT = "test/fixtures/trust/dispatch_demo";
let env, index, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-dispatch-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  index = buildCrossingIndex(env);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });
const tools = (c) => c.targets.map((t) => t.route).sort();

test("the pieces: a call's name expression, built output to source, a config property's values", () => {
  assert.equal(nameExpr(["{ name: call.function.name, arguments: {} }"]), "call.function.name");
  assert.equal(sourceOf("server/build/index.js", ["server/src/index.ts", "server/src/tools.ts"]), "server/src/index.ts");
  assert.deepEqual([...propertyValues(env.files, "tool")].sort(), ["company_overview", "risk_snapshot"]);
});

test("a model-chosen tool reaches every tool on the server the transport starts", () => {
  const c = index.all.find((x) => x.kind === "tool" && x.file === "app/chat.ts");
  assert.ok(c, JSON.stringify(index.all.map((x) => [x.kind, x.file])));
  assert.equal(c.dispatch, "model");
  assert.deepEqual(tools(c), ["company_overview", "risk_snapshot", "swot_stage"]);
  assert.match(c.note, /the model chooses the tool .*may call any of these/);
  assert.match(c.note, /stdio transport starts server\/src\/index\.ts: every tool registered there or in what it imports/);
});

test("a preset's tool is the literal values its config gives", () => {
  const c = index.all.find((x) => x.kind === "tool" && x.file === "app/presets.ts");
  assert.ok(c);
  assert.equal(c.dispatch, "config");
  assert.deepEqual(tools(c), ["company_overview", "risk_snapshot"]);
  assert.equal(c.path, "risk_snapshot|company_overview");
});
