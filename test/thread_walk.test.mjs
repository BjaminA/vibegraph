// WHAT A WALK FOLLOWS (2026-10-30, a field review's §3.6: a page's loops
// "reached" fetch through `el`, a DOM helper that calls nothing, and through
// `chip`, which only registers a click handler). Two rules, one module
// (src/shared/thread_walk.ts), read by the contract's round trips and the
// not-in-loop verb:
//   - a FORK ARROW is the caller's next step: a called helper is one step
//     node, and an M24 fork arrow leaves from the last call placed before an
//     `if`, so `label` in fork_demo carries an arrow into `show`'s fetching
//     arm. The loop over `label` cost a round trip and failed not-in-loop.
//   - a CALLBACK that runs later is not a call now: the JS builder stamps
//     `inCallback` on what an inline callback calls, the extractor marks the
//     edge `deferred` when an event, timer or promise runs it, and a loop
//     that registers handlers costs no fetch per iteration (page.mjs).
// Pinned against test/fixtures/threads/fork_demo.
//
//   npm run test:thread-walk
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { computeThreadContract } from "../src/server/thread_contract.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { newRegistry } from "../src/server/quality/verbs/index.ts";
import { walksInto } from "../src/shared/thread_walk.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/threads/fork_demo");
const EP = "app.py:main";

let env, thread;
before(() => {
  env = buildPolyglotEnvelope(FIXTURE).envelope;
  thread = env.threads.find((t) => t.entryPointId === EP);
  assert.ok(thread, `a thread for ${EP}: ${env.threads.map((t) => t.entryPointId)}`);
});
const nodeFor = (file, id) => (file ? env.files[file] : null)?.nodes.find((n) => n.id === id) ?? Object.values(env.files).flatMap((ir) => ir.nodes).find((n) => n.id === id) ?? null;

test("the shared helper does carry the caller's fork arrow (the shape this is about)", () => {
  const label = thread.nodes.find((n) => n.kind === "step" && n.label === "label");
  const arrow = thread.edges.find((e) => e.from === label.id && e.kind === "conditional" && thread.nodes.find((n) => n.id === e.to)?.kind === "container");
  assert.ok(arrow, "an arrow from label into show's arm");
  assert.match(arrow.irSource, /^module\/show\.fn\/if@/);
  assert.equal(walksInto(arrow, label, thread.nodes.find((n) => n.id === arrow.to)), false);
});

test("round trips: the loop over label costs none; the loop over fetch_one costs one", () => {
  const c = computeThreadContract(thread, { nodeFor, reaches: [], reachedBy: [] });
  const byLoop = Object.fromEntries(c.roundTrips.map((r) => [r.loopLabel, r.calls.map((k) => [k.label, k.via])]));
  assert.deepEqual(byLoop, { "for u in urls": [["requests.get", "fetch_one"]] });
});

test("not-in-loop: one violation, the call fetch_one makes, and nothing through label", () => {
  const stack = buildStackIndex(env, FIXTURE);
  const facts = buildQualityFacts({ envelope: env, root: FIXTURE, commit: "test", stack, entryPointId: EP });
  const r = newRegistry().run(facts, { rule: "not-in-loop", role: "http-client" });
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, ["app.py:module/fetch_one.fn/if@0/return@0"]);
  assert.match(r.reason, /inside `for u in urls` via fetch_one/);
  assert.doesNotMatch(r.reason, /for i in ids|via label/);
});

test("a helper's own arm is still walked: an `if` inside its definition", () => {
  const fetchOne = thread.nodes.find((n) => n.kind === "step" && n.label === "fetch_one");
  const own = thread.edges.filter((e) => e.from === fetchOne.id && e.kind === "conditional" && thread.nodes.find((n) => n.id === e.to)?.kind === "container");
  assert.equal(own.length, 1, "fetch_one's arrow into its own if");
  assert.equal(walksInto(own[0], fetchOne, thread.nodes.find((n) => n.id === own[0].to)), true);
});

// ── a callback that runs later ───────────────────────────────────────
const JS = "page.mjs:main";

test("the builder stamps what an inline callback calls, with when its receiver runs it", () => {
  const stamped = env.files["page.mjs"].nodes.filter((n) => n.inCallback).map((n) => [n.id, n.inCallback.map((c) => [c.by, c.runs])]);
  assert.deepEqual(stamped, [
    ["module/chip.fn/refresh.call", [["on", "later"]]],
    ["module/main.fn/for@1/fetch.call", [["b.addEventListener", "later"]]],
    ["module/main.fn/for@3/fetch.call", [["[u, u].forEach", "now"]]],
  ]);
  assert.equal(env.files["app.py"].nodes.some((n) => n.inCallback), false, "python never stamps it");
});

test("the thread keeps a deferred edge; only the two handlers' calls are deferred", () => {
  const t = env.threads.find((x) => x.entryPointId === JS);
  const deferred = t.edges.filter((e) => e.deferred).map((e) => [e.kind, e.from, e.to]).sort();
  assert.deepEqual(deferred, [
    ["contains", "page.mjs:main.fn/for@1", "external:fetch@1"],
    ["direct", "page.mjs:chip", "page.mjs:refresh"],
    ["direct", "page.mjs:main", "external:fetch@1"],
  ]);
});

test("round trips and not-in-loop: the loops that fetch now, not the loops that register handlers", () => {
  const t = env.threads.find((x) => x.entryPointId === JS);
  const c = computeThreadContract(t, { nodeFor, reaches: [], reachedBy: [] });
  assert.deepEqual(c.roundTrips.map((r) => [r.loop, r.calls.map((k) => k.id)]), [
    ["page.mjs:main.fn/for@2", ["external:fetch@2"]],
    ["page.mjs:main.fn/for@3", ["external:fetch@3"]],
  ]);
  const stack = buildStackIndex(env, FIXTURE);
  const facts = buildQualityFacts({ envelope: env, root: FIXTURE, commit: "test", stack, entryPointId: JS });
  const r = newRegistry().run(facts, { rule: "not-in-loop", target: "fetch" });
  assert.equal(r.verdict, "violated");
  assert.deepEqual([...r.offenders].sort(), ["page.mjs:module/main.fn/for@2/fetch.call", "page.mjs:module/main.fn/for@3/fetch.call"]);
});

// ── a callback handed to a project function no table names ───────────
test("the builder records what a function's body does with a parameter it may be handed a function in", () => {
  const runs = Object.fromEntries(env.files["helpers.mjs"].nodes.filter((n) => n.paramRuns).map((n) => [n.name, n.paramRuns]));
  assert.deepEqual(runs.onTap, [{ index: 1, name: "fn", runs: "later", via: "el.addEventListener" }]);
  assert.deepEqual(runs.each, [{ index: 1, name: "fn", runs: "now" }]);
  assert.deepEqual(runs.remember, [{ index: 0, name: "fn", runs: "later", via: "queue.push" }]);
  assert.deepEqual(runs.relay, [{ index: 0, name: "fn", passes: { call: "module/relay.fn/onTap.call", arg: 1 } }]);
});

test("the extractor follows the call to the helper (and one hop on); a function nothing defines stays as before", () => {
  const t = env.threads.find((x) => x.entryPointId === "tasks.mjs:main");
  const nodeFor = (f, id) => env.files[f]?.nodes.find((n) => n.id === id) ?? null;
  const c = computeThreadContract(t, { nodeFor, reaches: [], reachedBy: [] });
  // onTap registers, remember stores, relay passes to onTap: none fetches per iteration; each runs it now;
  // mystery is defined nowhere, so its callback is still walked as if called now (the named limit)
  assert.deepEqual(c.roundTrips.map((r) => r.loop), ["tasks.mjs:main.fn/for@1", "tasks.mjs:main.fn/for@4"]);
});
