// The project's facts are built once, not once per thread (2026-11-06, h007).
//
// A thread changes which entry point a verb reads and nothing about the
// project, but the rule loop rebuilt every file's facts for each thread a check
// routed to, and kept them: 8.76 GiB on a 115 MB envelope, so a session-start
// hook aborted on a mid-sized repository. The floors under test: the facts read
// from a thread say exactly what a build for that thread says, and the number
// of walks over the project does not grow with the number of threads.
//
//   npm run test:facts-once
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildQualityFacts, scopedFacts } from "../src/server/quality/facts.ts";
import { checkStatedRules } from "../src/server/constraint_report.ts";
import { buildStackIndex } from "../src/server/stack.ts";
import { newRegistry } from "../src/server/quality/verbs/index.ts";

const ROOT = "examples/fleet-telemetry";
const CHECKS = [
  { rule: "not-in-loop", target: "execute", except: ["insert_readings"] },
  { rule: "not-in-loop", role: "db" },
  { rule: "handles-failure", scope: "thread" },
  { rule: "annotated", at: "entry-point" },
  { rule: "guards", target: "notify", guard: "should_notify" },
];
// a result stamps when it ran; everything else must match
const withoutClock = (r) => ({ ...r, provenance: { ...r.provenance, at: null } });
let env, stack, base, project, eps;
before(() => {
  env = buildPolyglotEnvelope(ROOT).envelope;
  stack = buildStackIndex(env, ROOT);
  base = { envelope: env, root: ROOT, commit: "test", stack };
  project = buildQualityFacts(base);
  eps = env.threads.map((t) => t.entryPointId).filter(Boolean);
});

test("a verb reads the same from a thread's view as from a build for that thread", () => {
  const registry = newRegistry();
  assert.ok(eps.length > 20, "enough threads to mean something");
  const verdicts = new Set();
  for (const ep of eps) {
    for (const check of CHECKS) {
      const shared = registry.run(scopedFacts(project, { entryPointId: ep }), check);
      assert.deepEqual(withoutClock(shared), withoutClock(registry.run(buildQualityFacts({ ...base, entryPointId: ep }), check)), `${check.rule} on ${ep}`);
      verdicts.add(shared.verdict);
    }
  }
  assert.ok(verdicts.size > 1, "the comparison saw more than one verdict");
});

test("and from a set of files", () => {
  const registry = newRegistry();
  const scopeFiles = Object.keys(env.files).filter((f) => f.startsWith("telemetry/"));
  const check = { rule: "handles-failure", scope: "files" };
  assert.deepEqual(withoutClock(registry.run(scopedFacts(project, { scopeFiles }), check)), withoutClock(registry.run(buildQualityFacts({ ...base, scopeFiles }), check)));
});

test("a view adds its key and leaves the original alone", () => {
  const view = scopedFacts(project, { entryPointId: eps[0] });
  assert.equal(view.entryPointId, eps[0]);
  assert.equal(project.entryPointId, undefined);
  assert.deepEqual(Object.keys(view).sort(), [...Object.keys(project), "entryPointId"].sort(), "the same fields a build has");
});

test("a lazy fact stays lazy in a view, and is worked out once for all of them", () => {
  const fresh = buildQualityFacts(base);
  const view = scopedFacts(fresh, { entryPointId: eps[0] });
  assert.equal(typeof Object.getOwnPropertyDescriptor(view, "importEdges").get, "function", "a spread would have run it");
  assert.equal(view.importEdges, scopedFacts(fresh, { entryPointId: eps[1] }).importEdges, "one memo");
  assert.equal(view.importEdges, fresh.importEdges);
});

test("the walks over the project do not grow with the threads a check routes to", () => {
  const walks = (scope) => {
    let n = 0;
    const counted = { ...env, files: new Proxy(env.files, { ownKeys(t) { n += 1; return Reflect.ownKeys(t); } }) };
    const constraints = [{ id: "c1", kind: "invariant", text: "No database call in a loop.", source: "human", scope, check: { rule: "not-in-loop", role: "db" } }];
    const report = checkStatedRules({ envelope: counted, root: ROOT, constraints, commit: "test", stack });
    return { n, routed: report.results[0].threads.length };
  };
  const one = walks({ entryPointIds: [eps[0]] });
  const all = walks({ all: true });
  assert.equal(one.routed, 1);
  // every thread held whole: a test kept as its reach only is never checked (2026-11-19)
  const whole = env.threads.filter((t) => t.entryPointId && !t.slim).length;
  assert.ok(whole > 20, "enough whole threads to mean something");
  assert.equal(all.routed, whole, "the rule reached every thread held whole");
  assert.equal(all.n, one.n, `${eps.length} threads cost no more walks than one`);
});
