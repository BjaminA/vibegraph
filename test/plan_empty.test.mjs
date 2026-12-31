// An empty plan says why it is empty and one thing to do next
// (bench/hypotheses/h034-empty-plans.md), and never turns a shared word into a packet.
//   npm run test:plan-empty
import { test } from "node:test";
import assert from "node:assert/strict";
import { planWork } from "../src/server/plan_work.ts";

const fn = (name, line) => ({ id: `module/${name}.fn`, type: "function_def", name, line });
const FILES = {
  "src/billing/charge.py": { nodes: [fn("charge", 3), fn("spare_helper", 20)] },
  "src/people-search/index.py": { nodes: [fn("lonely_job", 1)] },
};
const THREADS = [{
  seed: { file: "src/billing/charge.py", qualifiedName: "charge:charge", irNodeId: "module/charge.fn" },
  entryPointId: "src/billing/charge.py:charge", filesReached: ["src/billing/charge.py"],
  nodes: [{ id: "charge:charge", kind: "seed", label: "charge", file: "src/billing/charge.py", irNodeId: "module/charge.fn" }],
}];
const RULES = [
  { id: "c1", kind: "invariant", text: "one door", scope: { all: true }, source: "human", createdAt: "", check: { rule: "callers-only", target: "charge", allow: ["src/billing/"] } },
  { id: "c2", kind: "invariant", text: "never mention `lonely_job`", scope: { all: true }, source: "human", createdAt: "" },
];
const plan = (task, facts = {}) => planWork({
  task, threads: THREADS, entryPoints: [{ id: "src/billing/charge.py:charge", kind: "route" }], skillFor: () => ({ exists: false, key: "", entryPointId: "" }),
  emptyFacts: { files: FILES, projectFiles: () => [...Object.keys(FILES), "game/balance.gd", "docs/DESIGN.md"], rules: RULES, ...facts },
});

test("no code named: it says so, and lists shared words as words, with no packet", () => {
  const p = plan("Make the people search faster and charge less for it");
  assert.equal(p.empty.cause, "names-no-code");
  assert.equal(p.packets.length, 0);
  assert.deepEqual(p.empty.alsoInTask, [
    { word: "charge", kind: "rule place", where: ["src/billing/charge.py:3 (rule c1)"], more: 0 },
    { word: "people-search", kind: "folder", where: ["src/people-search/"], more: 0 },
  ]);
  assert.match(p.planNote, /Names that also appear in the task \(a shared word, not a match/);
  assert.match(p.planNote, /No thread's remit matched/);
});

test("whole words only, and only a tested rule has a place", () => {
  const words = (t) => plan(t).empty.alsoInTask.map((a) => a.word);
  assert.deepEqual(words("Discharge the billings"), []);
  assert.deepEqual(words("A lonely job"), [], "c2 has no check, so its words are no tested place");
});

test("code VibeGraph read that no thread runs through: open it or seed it, or name its reached file", () => {
  const alone = plan("Speed up `lonely_job`");
  assert.equal(alone.empty.cause, "no-thread");
  assert.match(alone.empty.next, /seeds add src\/people-search\/index\.py/);
  const near = plan("Rename `spare_helper`");
  assert.equal(near.empty.cause, "no-thread");
  assert.match(near.empty.next, /Name its file .*src\/billing\/charge\.py/);
  assert.ok(plan("Rename the helper in src/billing/charge.py").packets.length, "and that advice makes a plan");
});

test("a file VibeGraph did not read is named as that, whatever its language", () => {
  const p = plan("Tune the punches in balance.gd (game/balance.gd)");
  assert.equal(p.empty.cause, "not-read");
  assert.deepEqual(p.empty.names, [{ name: "balance.gd", file: "game/balance.gd" }]);
});

test("a name nothing has is not found; outside git an unread file cannot be told apart and is not claimed", () => {
  const p = plan("Add `refund_all`");
  assert.equal(p.empty.cause, "not-found");
  assert.match(p.empty.why, /`refund_all`/);
  assert.equal(plan("Tune the punches in balance.gd", { projectFiles: () => null }).empty.cause, "not-found");
});

test("a plan with packets carries no cause, and a caller without the facts gets what it always got", () => {
  assert.equal(plan("Fix `charge`").empty, undefined);
  const bare = planWork({ task: "make it better", threads: THREADS, entryPoints: [], skillFor: () => ({ exists: false, key: "", entryPointId: "" }) });
  assert.equal(bare.empty, undefined);
  assert.match(bare.planNote, /^No thread's remit matched/);
});
