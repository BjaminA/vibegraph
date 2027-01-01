// WEB WORKERS (2026-10-30, a field review's §3.6: a page that runs its parser
// in a Web Worker started by `new Worker(ROOT + "…")` left the worker file
// unread, "deferred", with no hop to it). A worker script is read when a page
// or a parsed file starts it (src/server/source_admission.ts), runs as a
// `web-worker` entry with its message handler as a second one
// (scripts/discover_project.mjs), and the start is a hop that lands on that
// handler, said as a worker (crossings.ts, the contract, the map's
// "postMessage"). Pinned against test/fixtures/web/worker_demo.
//
//   npm run test:web-workers
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { crossingHead } from "../src/server/thread_contract.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/web/worker_demo");

let built, env, hops;
before(() => {
  built = buildPolyglotEnvelope(FIXTURE);
  env = built.envelope;
  hops = buildCrossingIndex(env).all.filter((c) => c.kind === "command");
});

test("admission: a script a page starts as a worker is read; one nothing starts is not", () => {
  const why = Object.fromEntries(built.ledger.admitted.map((a) => [a.file, a.reason]));
  assert.equal(why["ui/reader-worker.js"], "started as a Web Worker by ui/index.html", "new Worker(ROOT + \"ui/reader-worker.js\")");
  assert.equal(why["public/sw.js"], "started as a Web Worker by ui/index.html", "register(\"/sw.js\"), served from public/");
  assert.match(built.ledger.deferred.find((d) => d.file === "legacy/old-worker.js")?.reason ?? "", /nothing names, imports, starts or runs it, and it is not a Worker/);
});

test("discovery: the worker and its message handler are entries, never routes", () => {
  const byId = Object.fromEntries(env.entryPoints.map((e) => [e.id, e]));
  for (const id of ["ui/reader-worker.js:module", "ui/reader-worker.js:onmessage", "public/sw.js:module"]) {
    assert.equal(byId[id]?.framework, "web-worker", id);
    assert.equal(byId[id]?.kind, "cli", `${id} is not a network route`);
  }
  assert.equal(byId["ui/reader-worker.js:onmessage"].metadata.handler, "message");
  assert.equal(byId["public/sw.js:onmessage"], undefined, "no handler, no handler entry");
  const handler = env.threads.find((t) => t.entryPointId === "ui/reader-worker.js:onmessage");
  assert.ok(handler.nodes.some((n) => n.label === "fetch"), "the handler's thread reaches its fetch");
});

test("the hop: a worker start lands on the message handler, said as a worker", () => {
  assert.deepEqual(hops.map((c) => [c.file, c.path, c.worker, c.confidence, c.targets.map((t) => t.entryPointId)]), [
    ["ui/index.html", "ui/reader-worker.js", true, "path", ["ui/reader-worker.js:onmessage"]],
    ["ui/index.html", "/sw.js", true, "path", ["public/sw.js:module"]],
  ]);
  assert.match(hops[0].note, /started as a Web Worker \(new Worker\); the two exchange messages by postMessage/);
  assert.match(hops[1].note, /started as a Web Worker \(navigator\.serviceWorker\.register\)/);
  assert.equal(crossingHead(hops[0]), "starts the Web Worker `ui/reader-worker.js`");
});

test("a page is never a command's target: the service worker's cache list names one", () => {
  assert.equal(hops.some((c) => c.file === "public/sw.js"), false);
});
