// FORMING A DIRECTION WHERE NONE EXISTS (2026-10-06, direction review M2).
// A finished project had no plan, and the only way to start one was to write
// it from memory. Fixture: a copy of test/fixtures/system/processes_demo with
// its plan removed and a README its people wrote. Pinned: `plan observe`
// starts a plan for zero tokens from what the code does — its processes, who
// each runs as — every item PROPOSED and grounded in the fact it came from,
// the objective said to be unstated (and starting a plan stays a person's
// step); `plan draft --direction` hands the project's own prose to a model
// (here a saved reply) and its objective, principles and names pass the quote
// gate — a made-up quote is dropped, an unquoted line is INFERRED; the
// objective lands as a question a person adopts, without its citation; a
// principle keeps its checkable half for `plan promote`.
//
//   npm run test:plan-direction
import { personEnv } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadPlan } from "../src/server/plan_store.ts";
import { decideDocTrust } from "../src/server/doc_trust.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { OBSERVED_OBJECTIVE } from "../src/server/plan_observe.ts";
import { saveBrief } from "../src/server/brief_store.ts";
import { loadArchStore, saveArchStore } from "../src/server/arch_store.ts";

let tmp, root;
const cli = (args, env = {}) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args, "--root", root], { encoding: "utf-8", env: personEnv(env) });
const README = `# Order ledger

Orders are released only by the runner, each run under an account made for that run.

- The runner is the only process that writes release status.
- The order service answers status queries and never writes.
`;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-direction-plan-"));
  root = join(tmp, "p");
  cpSync("test/fixtures/system/processes_demo", root, { recursive: true });
  rmSync(join(root, ".vibegraph/plan.json"));
  writeFileSync(join(root, "README.md"), README);
  // 2026-10-27: the README is read once a person confirms it (doc_trust.ts); this suite is about what the draft does with it
  decideDocTrust(root, "all", true, { who: "test" });
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("starting a plan from the code is a person's step", () => {
  const r = cli(["plan", "observe"], { CLAUDECODE: "1" });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /would START a plan/);
  assert.equal(loadPlan(root), null);
});

test("plan observe: the code's processes and identities, every item proposed and grounded", () => {
  const r = cli(["plan", "observe"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const plan = loadPlan(root);
  assert.equal(plan.objective, OBSERVED_OBJECTIVE);
  assert.deepEqual(plan.processes.map((p) => [p.id, p.runsAs ?? null, p.status]).sort(), [
    ["root-scripts", null, "proposed"], ["runner", "runner-run", "proposed"], ["server", "svc-user", "proposed"],
  ]);
  assert.deepEqual(plan.principals.map((p) => p.id).sort(), ["runner-run", "svc-user"]);
  assert.ok([...plan.processes, ...plan.principals].every((x) => /^observed: /.test(x.groundedIn)));
  assert.deepEqual(plan.processes.find((p) => p.id === "runner").entryPoints, ["svc/runner.ts:main"]);
  assert.ok(plan.open.some((q) => /What is this project for/.test(q.text)));
  assert.match(cli(["plan", "observe"]).stdout, /nothing new observed/);
});

test("plan draft --direction: the prose goes to the model; the gate keeps only what it can quote", () => {
  const dry = cli(["plan", "draft", "--direction", "--dry-run"]);
  assert.match(dry.stdout, /DIRECTION draft/);
  assert.match(dry.stdout, /=== DOCUMENT 1: README\.md ===/);
  const reply = join(tmp, "reply.json");
  writeFileSync(reply, JSON.stringify([
    { op: "objective", text: "Release orders only through the runner, under a per-run account", cite: "Orders are released only by the runner, each run under an account made for that run." },
    { op: "add", section: "policies", item: { text: "only the runner writes release status", why: "the README says so", check: { rule: "callers-only", target: "release", files: ["svc/runner.ts", "lib/logic.ts"] }, cite: "The runner is the only process that writes release status." } },
    { op: "add", section: "policies", item: { text: "the order service is read-only", why: "stated", cite: "The order service is strictly read-only by contract." } },
    { op: "add", section: "policies", item: { text: "one account per run", why: "inferred" } },
    { op: "name", id: "server", label: "order service", cite: "The order service answers status queries and never writes." },
  ]));
  const r = cli(["plan", "draft", "--direction", "--reply", reply]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /1 dropped/);
  assert.match(r.stdout, /inferred: policies one account per run/);
  const plan = loadPlan(root);
  const q = plan.open.find((x) => x.text.startsWith("Proposed objective:"));
  assert.match(q.text, /\(cited: "Orders are released only by the runner/);
  assert.equal(plan.processes.find((p) => p.id === "server").label, "order service");
  const pol = plan.policies.find((p) => p.text === "only the runner writes release status");
  assert.equal(pol.status, "proposed");
  assert.deepEqual(pol.check.rule, "callers-only");
  assert.ok(!plan.policies.some((p) => p.text === "the order service is read-only"), "a made-up quote is dropped");
});

test("2026-10-20 (live setup run): one item the plan refuses is dropped and named, never the whole draft; a refused reply is kept", () => {
  // the session paid for four drafts: `check: null` refused all of them, then a two-sentence principle did
  const reply = join(tmp, "reply-mixed.json");
  writeFileSync(reply, JSON.stringify([
    { op: "add", section: "policies", item: { text: "status is written by the runner alone", why: "the README", check: null, cite: "The runner is the only process that writes release status." } },
    { op: "add", section: "policies", item: { text: `The order service answers status queries and never writes, ${"because the runner owns every release decision and ".repeat(5)}so on.`, why: "over the one-line cap", cite: "The order service answers status queries and never writes." } },
  ]));
  const r = cli(["plan", "draft", "--direction", "--reply", reply]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /1 item\(s\) proposed/);
  assert.match(r.stdout, /the plan refused 1 item\(s\) \(the rest were written\):\n {2}refused: policies "The order service answers status queries and never writes, because the…": text: 320 characters, over the limit of 240 \(one sentence\)/); // 2026-12-04 (plan feedback 8): the refusal names the field, the length and the limit
  const pol = loadPlan(root).policies.find((p) => p.text === "status is written by the runner alone");
  assert.ok(pol && !("check" in pol), "check: null means no check");
  // a reply nothing survives, from a model: kept, with the command that re-reads it
  const STUB = join(process.cwd(), "test/fixtures/run_effects/fake_claude_json.mjs");
  const k = cli(["plan", "draft", "--direction"], { VG_CLAUDE_BIN: STUB, FAKE_SYNTH_RESPONSE: "I could not find a direction in these documents.", VG_CACHE_DIR: join(tmp, "cache") });
  assert.equal(k.status, 1);
  const kept = /the reply is kept: (\S+)/.exec(k.stdout + k.stderr)?.[1];
  assert.ok(kept, k.stdout + k.stderr);
  assert.match(k.stdout + k.stderr, /re-read it without spending: vibegraph-knowledge plan draft --direction --root \S+ --reply \S+draft-direction\.txt/);
});

test("2026-10-20 (setup): the draft also reads what a person ratified — the Brief and the groups — and asks for axioms that can be wrong", () => {
  saveBrief(root, { version: "1", ratified: { spec: { function: [{ text: "Releases signed orders to partners through one runner", cites: ["svc/runner.ts"] }], method: [], feature: [] }, at: "2026-10-20T10:00:00.000Z", by: "ben", model: "test" } });
  saveArchStore(root, { ...loadArchStore(root), groups: [{ id: "g1", kind: "host", label: "Release host", wraps: [], note: "the runner and its queue, one box" }], ratified: { at: "2026-10-20T10:00:00.000Z", model: "test" } });
  const dry = cli(["plan", "draft", "--direction", "--dry-run"]);
  assert.match(dry.stdout, /=== DOCUMENT \d+: the ratified Brief \(\.vibegraph\/brief\.json\) ===[\s\S]*Releases signed orders to partners through one runner/);
  assert.match(dry.stdout, /=== DOCUMENT \d+: the ratified architecture groups \(\.vibegraph\/architecture\.json\) ===\n- Release host: the runner and its queue, one box/);
  assert.match(dry.stdout, /concrete enough to be WRONG/, "the hint asks for axioms that name something");
  // a principle quoting the Brief passes the gate
  const reply = join(tmp, "reply-brief.json");
  writeFileSync(reply, JSON.stringify([{ op: "add", section: "policies", item: { text: "every release goes through the one runner", why: "the Brief", cite: "Releases signed orders to partners through one runner" } }]));
  const r = cli(["plan", "draft", "--direction", "--reply", reply]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(loadPlan(root).policies.some((p) => p.text === "every release goes through the one runner" && p.groundedIn));
});

test("a person adopts the objective from the inbox — without its citation", () => {
  const item = buildInbox(root).find((i) => i.kind === "objective");
  assert.ok(item);
  const r = decideInbox(root, item.id, "agree");
  assert.ok(r.ok, r.detail);
  assert.equal(loadPlan(root).objective, "Release orders only through the runner, under a per-run account");
});

// 2026-10-26 (field use: the objective had to be written cold in the GUI):
// the Plan panel's "Suggest one from the project's documents": the same
// documents and gate as `plan draft --direction`, run by the server.
test("the panel's suggestion: with no plan it starts one, saved only when the draft lands", async () => {
  const { planDirectionRun } = await import("../src/server/plan_direction_run.ts");
  const fresh = join(tmp, "fresh");
  cpSync("test/fixtures/system/processes_demo", fresh, { recursive: true });
  rmSync(join(fresh, ".vibegraph/plan.json"));
  writeFileSync(join(fresh, "README.md"), README);
  // 2026-10-27: before a person confirms the README, nothing is read, and the run says why
  const unasked = await planDirectionRun(fresh, async () => { throw new Error("no model call before the README is confirmed"); });
  assert.equal(unasked.ok, false);
  assert.match(unasked.error, /nothing confirmed to read: 1 project document not confirmed as trustworthy.*README\.md/);
  decideDocTrust(fresh, "all", true, { who: "test" });
  let prompt = "";
  const nothing = await planDirectionRun(fresh, async () => null);
  assert.equal(nothing.ok, false);
  assert.equal(loadPlan(fresh), null, "a model that returned nothing starts no plan");
  const steps = [];
  const r = await planDirectionRun(fresh, async (p) => {
    prompt = p;
    return JSON.stringify([
      { op: "objective", text: "Release orders only through the runner", cite: "Orders are released only by the runner, each run under an account made for that run." },
      { op: "add", section: "policies", item: { text: "the order service never writes", why: "stated", cite: "The order service answers status queries and never writes." } },
      { op: "add", section: "policies", item: { text: "made up", why: "nowhere", cite: "This sentence appears in no document at all." } },
    ]);
  }, (t) => steps.push(t));
  assert.equal(r.ok, true, r.error);
  assert.match(prompt, /DIRECTION draft/);
  assert.match(steps[0], /reading \d+ documents?.*README\.md/);
  assert.match(r.detail, /^an objective proposed: adopt it/);
  const plan = loadPlan(fresh);
  assert.equal(plan.objective, OBSERVED_OBJECTIVE, "the objective waits for a person");
  assert.ok(plan.open.some((q) => q.text.startsWith("Proposed objective: Release orders only through the runner")));
  assert.ok(plan.policies.some((p) => p.text === "the order service never writes" && p.status === "proposed"));
  assert.ok(!plan.policies.some((p) => p.text === "made up"), "the gate still drops a quote nothing says");
  // nothing to read: said, and nothing written
  const bare = join(tmp, "bare");
  cpSync("test/fixtures/system/processes_demo", bare, { recursive: true });
  rmSync(join(bare, ".vibegraph/plan.json"));
  rmSync(join(bare, "README.md"), { force: true });
  const none = await planDirectionRun(bare, async () => { throw new Error("must not be called"); });
  assert.equal(none.ok, false);
  assert.match(none.error, /there is nothing to read: .*State the objective yourself/);
  assert.equal(loadPlan(bare), null);
});
