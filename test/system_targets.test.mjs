// Where the system tier says an effect goes (scripts/effect_target.py).
//
// The tier named an http host from a URL in the call's PREVIEW, and every
// call without one went to ONE `external_http:unknown` card. A TypeScript or
// bash call node carries no preview, so on this fixture all eleven http calls
// landed there, a comment inside an IIFE that said "cache" made a cache card,
// and a local Set called `got` was read as the `got` client (verified on the
// commit before, in a worktree). A target is now read from the crossing that
// joins the call to a route here, then from the URL argument; anything else is
// counted on the caller's card with its reason.
//
// Fixture: test/fixtures/system/http_targets (an express service, a Node
// client, a bash ops script and a Python report).
//
// Run: npm run test:system-targets

import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { buildPolyglotEnvelope, ROOT } from "../scripts/regen_polyglot.mjs";

const FIXTURE = join(ROOT, "test", "fixtures", "system", "http_targets");
const { envelope: env } = buildPolyglotEnvelope(FIXTURE);
const sys = env.system;
const edgesTo = (to) => sys.edges.filter((e) => e.to === to);
const card = (id) => sys.subsystems.find((s) => s.id === id);

test("no call goes to a made-up host", () => {
  assert.deepEqual(sys.subsystems.filter((s) => /:unknown$/.test(s.id)).map((s) => s.id), []);
  for (const e of sys.edges) assert.notEqual(e.to, "external_http:unknown");
});

test("a call a crossing joined to a route here is a call into that route, at the crossing's confidence", () => {
  const items = edgesTo("backend:api/server.ts:listItems");
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "calls");
  assert.equal(items[0].evidence, "crossing");
  // the client states no method and fetch defaults to GET: path, not path+method
  assert.equal(items[0].confidence, "path");
  assert.deepEqual(items[0].refs, ["client/sync.ts:11"]);
  assert.equal(items[0].effectKind, undefined, "a call into a route is not an effect edge");

  const orders = edgesTo("backend:api/server.ts:createOrder");
  assert.equal(orders.length, 1);
  // a variable base URL, a POST both sides parsed
  assert.equal(orders[0].confidence, "path+method");
  assert.equal(orders[0].viaThread, "client/sync.ts:main");
});

test("a host written in the URL argument names its card, in TS, bash and a Python keyword", () => {
  const status = edgesTo("external_http:status.example.org");
  assert.deepEqual(status.map((e) => `${e.from} ${e.confidence}`).sort(),
    ["backend:client/sync.ts:main high", "backend:ops/check.sh:main high"]);
  // a `url=` keyword, and a chain whose node keeps only `.json()`'s arguments
  const reports = edgesTo("external_http:reports.example.com");
  assert.deepEqual(reports.map((e) => [e.confidence, e.refs.join()]), [["high", "tools/report.py:9,tools/report.py:11"]]);
  assert.ok(card("external_http:status.example.org"));
});

test("a host only written as a fallback inside the URL is low confidence", () => {
  const relay = edgesTo("external_http:relay.example.net");
  assert.deepEqual(relay.map((e) => [e.confidence, e.refs.join()]), [["low", "client/sync.ts:14"]]);
});

test("the rest is counted on the caller's card, with why", () => {
  const u = card("backend").unresolvedEffects?.http;
  assert.ok(u, "the backend card carries the unresolved calls");
  assert.equal(u.count, 4);
  assert.deepEqual(u.reasons, {
    "the base URL is a variable": 2,
    "a same-origin path no route here was matched to": 1,
    "the URL is a variable": 1,
  });
  assert.deepEqual(u.refs, ["client/sync.ts:15", "client/sync.ts:17", "ops/check.sh:7", "tools/report.py:10"]);
});

test("cache is a match on a call's NAME, not on an IIFE's body text", () => {
  assert.equal(card("cache"), undefined);
  assert.equal(edgesTo("cache").length, 0);
});

test("a local named like an http client is not the client (the jsts parser)", () => {
  const nodes = env.files["client/sync.ts"].nodes;
  const has = nodes.filter((n) => (n.callTarget ?? n.funcName) === "got.has");
  assert.equal(has.length, 1);
  assert.equal(has[0].effectKind, undefined);
  assert.equal(has[0].isEffect, false);
  // fetch is a runtime global and keeps its effect with no import
  assert.ok(nodes.some((n) => n.funcName === "fetch" && n.effectKind === "http"));
});

test("the envelope still validates against the pinned schema", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(JSON.parse(readFileSync(join(ROOT, "schemas", "project_ir.schema.json"), "utf-8")));
  assert.equal(validate(env), true, JSON.stringify(validate.errors, null, 2));
});
