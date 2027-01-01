// Slim test threads (2026-11-20, bench h021). The DEFAULT since 2026-11-19;
// VG_TEST_THREADS=full keeps every test thread whole (the `full` envelope here).
// On two 1,000-file projects, test threads were 91 to 94% of all threads and
// held 96 to 99% of the thread bytes, each re-writing the library code it
// reaches. With the switch, a test's thread keeps its reach only. What must
// hold, on the fleet example (11 test entry points):
//   - "tested by" and "affected tests" are identical with and without it;
//   - every non-test thread is byte-identical;
//   - no stated rule's verdict differs, and a check is never run on a slim thread;
//   - a slim thread's contract says it is one.
//
//   npm run test:slim-test-threads
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildStackIndex } from "../src/server/stack.ts";
import { packetStackLine, formatSystemSpec } from "../src/server/stack_spec.ts";
import { calledLine, isSlimThread } from "../src/shared/stack_called.ts";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";
import { applyPlanOps } from "../src/server/plan_ops.ts";
import { reconcilePlan } from "../src/server/plan_reconcile.ts";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { testReach, affectedTests } from "../src/shared/test_reach.ts";
import { checkStatedRules } from "../src/server/constraint_report.ts";
import { computeThreadContract, formatContractBlock } from "../src/server/thread_contract.ts";

const ROOT = "examples/fleet-telemetry";
let full, slim;
before(() => {
  process.env.VG_TEST_THREADS = "full";
  try { full = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope; } finally { delete process.env.VG_TEST_THREADS; }
  slim = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope; // the default
});
const tests = (env) => new Set(env.entryPoints.filter((e) => e.kind === "test").map((e) => e.id));
const bytes = (threads) => threads.reduce((n, t) => n + JSON.stringify(t).length, 0);

test("only test threads are slimmed; every other thread is byte-identical", () => {
  const ids = tests(full);
  assert.ok(ids.size >= 10, `the example has test entry points (${ids.size})`);
  assert.equal(slim.threads.length, full.threads.length);
  for (const [i, t] of full.threads.entries()) {
    const s = slim.threads[i];
    assert.equal(s.entryPointId, t.entryPointId);
    if (ids.has(t.entryPointId)) {
      assert.equal(s.slim, true, t.entryPointId);
      assert.deepEqual(s.edges, []);
      assert.ok(s.nodes.every((n) => (n.kind === "seed" || n.kind === "step") && Object.keys(n).sort().join() === "file,id,irNodeId,kind"), "four fields, steps and the seed only");
      assert.deepEqual(s.filesReached, t.filesReached, "the reach is the full walk's");
    } else {
      assert.equal(s.slim, undefined);
      assert.equal(JSON.stringify(s), JSON.stringify(t), `${t.entryPointId} is untouched`);
    }
  }
});

test("test threads shrink by most of their bytes", () => {
  const ids = tests(full);
  const a = bytes(full.threads.filter((t) => ids.has(t.entryPointId))), b = bytes(slim.threads.filter((t) => ids.has(t.entryPointId)));
  assert.ok(b < a * 0.35, `test thread bytes ${a} -> ${b}`);
});

test("'tested by' and 'affected tests' are identical", () => {
  const plain = (m) => JSON.stringify([...m.entries()].sort((x, y) => x[0].localeCompare(y[0])));
  assert.equal(plain(testReach(slim.threads, slim.entryPoints)), plain(testReach(full.threads, full.entryPoints)));
  for (const files of [["telemetry/storage.py"], ["telemetry/alerts.py", "telemetry/ingest.py"], ["gateway/src/server.ts"]]) {
    assert.deepEqual(affectedTests(slim.threads, slim.entryPoints, files), affectedTests(full.threads, full.entryPoints, files), files.join());
  }
});

test("no stated rule's verdict differs, and a thread-scoped check is never run on a slim thread", () => {
  const stated = JSON.parse(readFileSync(`${ROOT}/.vibegraph/constraints.json`, "utf-8")).constraints;
  const extra = { id: "x1", kind: "invariant", text: "notify sits behind should_notify", scope: { all: true }, source: "human", createdAt: "", check: { rule: "guards", target: "notify", guard: "should_notify" } };
  const run = (env) => checkStatedRules({ envelope: env, root: ROOT, constraints: [...stated, extra] });
  const a = run(full), b = run(slim);
  assert.deepEqual(b.results.map((r) => `${r.id}|${r.rule}|${r.verdict}`), a.results.map((r) => `${r.id}|${r.rule}|${r.verdict}`));
  const ids = tests(slim);
  for (const r of b.results) for (const t of r.threads) assert.ok(!ids.has(t.entryPointId), `${r.id} ${r.rule} ran on the slim thread ${t.entryPointId}`);
  const x = b.results.find((r) => r.id === "x1");
  if (x.verdict === "pass") assert.ok(x.notFollowed.some((n) => /test thread\(s\) kept as their reach only/.test(n)), x.notFollowed.join("; "));
});

test("a rule whose every thread is slim is unverifiable, never a pass", () => {
  const ep = [...tests(slim)][0];
  const only = { id: "t1", kind: "invariant", text: "x", scope: { entryPointIds: [ep] }, source: "human", createdAt: "", check: { rule: "guards", target: "notify", guard: "should_notify" } };
  const r = checkStatedRules({ envelope: slim, root: ROOT, constraints: [only] }).results[0];
  assert.equal(r.verdict, "unverifiable", r.reason);
  assert.match(r.reason, /reach only/);
});

// 2026-11-19: the three readers that did not know a slim thread.
test("stack: a slim thread's calls are unknown, never 'not called'", () => {
  const ids = tests(slim);
  const a = buildStackIndex(full, ROOT), b = buildStackIndex(slim, ROOT);
  for (const ep of ids) assert.ok(!(ep in b.byThreadCalled), `${ep} has no called entry`);
  for (const t of full.threads) if (!ids.has(t.entryPointId)) assert.deepEqual(b.byThreadCalled[t.entryPointId], a.byThreadCalled[t.entryPointId], t.entryPointId);
  assert.deepEqual(b.byThread, a.byThread, "presence is the full walk's");
  // per tool: every test thread it is present on is counted as unread, and none is in calledOn
  let unread = 0;
  for (const t of b.tools) {
    const n = t.threads.filter((ep) => ids.has(ep)).length;
    assert.equal(t.calledUnread ?? 0, n, t.tool);
    assert.ok((t.calledOn ?? []).every((ep) => !ids.has(ep)), t.tool);
    unread += n;
  }
  assert.ok(unread > 0, "the example's tests reach files that hold tools");
  assert.ok(a.tools.every((t) => t.calledUnread === undefined), "nothing is unread with the switch off");
  const ep = [...ids].find((id) => (b.byThread[id] ?? []).length);
  assert.match(packetStackLine(b, ep), /calls not read: a test kept as its reach only/);
  assert.doesNotMatch(packetStackLine(b, ep), /not called on this thread/);
  // the spec marks non-ambient tools only: some test thread reaches one, and none is ever "not called"
  const specs = [...ids].map((id) => formatSystemSpec(b, [], { entryPointId: id }));
  assert.ok(specs.some((s) => /calls were not read/.test(s)));
  assert.ok(specs.every((s) => !/not called on this thread|CALLED here/.test(s)));
});

test("stack panel line: unread threads are counted apart", () => {
  assert.equal(calledLine(5, 0, 0), "present in 5 thread(s), called on none");
  assert.equal(calledLine(5, 2, 0), "called on 2 thread(s); present in 3 more");
  assert.equal(calledLine(5, 2, 3), "called on 2 thread(s); 3 test thread(s) not read for calls");
  assert.equal(calledLine(5, 0, 2), "present in 3 thread(s), called on none; 2 test thread(s) not read for calls");
  assert.match(calledLine(4, 0, 4), /none of them read for calls/);
  assert.equal(isSlimThread(slim.threads.find((t) => t.slim)), true);
  assert.equal(isSlimThread(full.threads[0]), false);
});

test("export: no contract page for a slim thread, and the index and README say how many", () => {
  const out = mkdtempSync(join(tmpdir(), "vg-slim-export-"));
  const out0 = mkdtempSync(join(tmpdir(), "vg-full-export-"));
  delete process.env.VG_TEST_THREADS;
  try {
    const r = exportKnowledge({ root: ROOT, out, commit: "test" }); // the default
    const ids = tests(slim);
    assert.equal(r.slimTests, ids.size);
    assert.equal(r.threads, slim.threads.length - ids.size);
    const pages = readdirSync(join(out, "threads")).filter((f) => f !== "INDEX.md");
    assert.equal(pages.length, r.threads, "one page per thread with a contract");
    const index = readFileSync(join(out, "threads", "INDEX.md"), "utf-8");
    assert.match(index, new RegExp(`${ids.size} test thread\\(s\\) are not listed`));
    assert.match(index, /"not read", never "none"/);
    for (const ep of ids) assert.ok(!index.includes(`| \`${ep}\` |`), ep);
    assert.match(readFileSync(join(out, "README.md"), "utf-8"), new RegExp(`${ids.size} test threads kept as their reach only`));
    // "Tested by" still names the tests on the pages that are written
    const some = pages.map((f) => readFileSync(join(out, "threads", f), "utf-8")).filter((s) => /Tested by/.test(s));
    assert.ok(some.length > 0);
    process.env.VG_TEST_THREADS = "full";
    const r0 = exportKnowledge({ root: ROOT, out: out0, commit: "test" });
    assert.equal(r0.slimTests, 0);
    assert.equal(r0.threads, full.threads.length);
  } finally { delete process.env.VG_TEST_THREADS; rmSync(out, { recursive: true, force: true }); rmSync(out0, { recursive: true, force: true }); }
});

// Found by the sweep that made slim the default: plan check read a planned
// thread's steps from a slim thread and called the plan drifted.
test("plan check: a planned thread realised by a slim test thread is unverified, never drifted or realised", () => {
  const ep = slim.threads.find((x) => x.slim && x.nodes.length > 1).entryPointId;
  const planFor = (primary) => {
    let plan = applyPlanOps(null, [{ op: "set-objective", text: "Readings are normalised" }], "human").plan;
    plan = applyPlanOps(plan, [{ op: "add", section: "threads", item: { id: ep, entry: "test", serves: "normalised readings", primary } }], "human").plan;
    return plan;
  };
  const verdict = (env, primary) => reconcilePlan(planFor(primary), env, buildStackIndex(env, ROOT), ROOT).findings.find((x) => x.section === "threads");
  for (const primary of [["no_such_step_anywhere"], ["normalize_reading"]]) {
    const f = verdict(slim, primary);
    assert.equal(f.verdict, "unverified", `${primary}: ${f.detail}`);
    assert.match(f.detail, /kept as its reach only/);
  }
  // with whole test threads the same plan is decided
  assert.equal(verdict(full, ["no_such_step_anywhere"]).verdict, "drifted");
});

test("a slim thread's contract says it is one", () => {
  const t = slim.threads.find((x) => x.slim);
  const c = computeThreadContract(t, { nodeFor: () => null, reaches: [], reachedBy: [] });
  assert.match(formatContractBlock(c), /A TEST, kept as its reach only[\s\S]*never "none"/);
});
