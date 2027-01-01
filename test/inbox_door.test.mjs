// THE PANE DOOR (2026-10-26, /vibegraph-control). The VibeGraph pane beside a
// Claude Code chat decides an inbox item when the person presses a button
// there: it runs `inbox agree|reject <id> --via pane --expect <stamp>` with
// VG_DECISION_VIA=pane and Claude's marks removed. Pinned, against the real
// CLI with no terminal and no test escape: without a terminal a decision is
// refused as before; the flag and the marker pass only together; Claude's mark
// refuses even both; an item that changed since it was listed is refused; and
// every decision records who and the door (pane, viewer, terminal), which the
// CLI inbox did not record at all before.
//
//   npm run test:inbox-door
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildInbox, decideInbox, itemStamp } from "../src/server/inbox.ts";
import { addConstraint, loadConstraints } from "../src/server/constraint_store.ts";
import { proposeConstraintEdit } from "../src/server/constraint_edit.ts";
import { loadArchStore, saveArchStore } from "../src/server/arch_store.ts";
import { loadPlan, savePlan } from "../src/server/plan_store.ts";
import { personName } from "../src/server/person.ts";
import { personEnv } from "./helpers/person.mjs";

let tmp, root;
// a child with no terminal and none of the escapes: what the pane's command is
const bare = () => {
  const env = personEnv();
  for (const k of ["NODE_TEST_CONTEXT", "VG_PERSON_NO_TTY", "VG_DECISION_VIA"]) delete env[k];
  return env;
};
const cli = (args, env = {}) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args, "--root", root], { encoding: "utf-8", env: { ...bare(), ...env } });
const out = (r) => r.stdout + r.stderr;

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-door-"));
  root = join(tmp, "p");
  cpSync("test/fixtures/system/views_demo", root, { recursive: true });
  addConstraint(root, { kind: "invariant", text: "Only the decider writes status", scope: { all: true } }, "agent");
  const human = addConstraint(root, { kind: "invariant", text: "Requests are never deleted", scope: { all: true } }, "human");
  assert.ok(!proposeConstraintEdit(root, human.id, { text: "Requests are never deleted or rewritten" }, { by: "agent", why: "a rewrite loses who asked" }).error);
  const store = loadArchStore(root);
  store.proposal = { at: "2026-10-26T09:00:00.000Z", model: "stub", groups: [{ id: "g-edge", kind: "network", label: "the edge", wraps: [], evidence: [] }], names: {}, refused: [] };
  store.scopes = { "tool:fetch": { node: "tool:fetch", proposed: { at: "2026-10-26T09:00:00.000Z", model: "stub", summary: "the HTTP client", words: [{ word: "call", evidence: ["lib/store.ts:3"] }], in: [], out: [], refused: [] } } };
  saveArchStore(root, store);
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("with no terminal a decision is still refused, and --via takes only the pane", () => {
  const r = cli(["inbox", "agree", "rule:c1"]);
  assert.equal(r.status, 1, out(r));
  assert.match(out(r), /no terminal is attached/);
  assert.equal(loadConstraints(root).find((c) => c.id === "c1").source, "agent", "nothing decided");
});

test("the pane door: flag and marker pass only together, and never under Claude's mark", () => {
  const flagOnly = cli(["inbox", "agree", "rule:c1", "--via", "pane"]);
  assert.equal(flagOnly.status, 1, out(flagOnly));
  assert.match(out(flagOnly), /one without the other is refused/);
  const markOnly = cli(["inbox", "agree", "rule:c1"], { VG_DECISION_VIA: "pane" });
  assert.equal(markOnly.status, 1, out(markOnly));
  assert.match(out(markOnly), /one without the other is refused/);
  const claude = cli(["inbox", "agree", "rule:c1", "--via", "pane"], { VG_DECISION_VIA: "pane", CLAUDECODE: "1" });
  assert.equal(claude.status, 1, out(claude));
  assert.match(out(claude), /Claude Code is running this command/);
  const entry = cli(["inbox", "agree", "rule:c1", "--via", "pane"], { VG_DECISION_VIA: "pane", CLAUDE_CODE_ENTRYPOINT: "vscode" });
  assert.equal(entry.status, 1, "the second mark refuses it too");
  assert.equal(loadConstraints(root).find((c) => c.id === "c1").source, "agent", "nothing decided by any of those");

  const pane = cli(["inbox", "agree", "rule:c1", "--via", "pane"], { VG_DECISION_VIA: "pane" });
  assert.equal(pane.status, 0, out(pane));
  assert.match(pane.stdout, new RegExp(`decided by ${personName(root).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} through the VibeGraph pane in Claude Code`));
  const c1 = loadConstraints(root).find((c) => c.id === "c1");
  assert.equal(c1.source, "human");
  assert.deepEqual({ who: c1.changes.at(-1).who, via: c1.changes.at(-1).via }, { who: personName(root), via: "pane" });
});

test("the person decides on what was shown: a changed item is refused, the listed one passes", () => {
  const list = JSON.parse(cli(["inbox", "--json"], { NODE_TEST_CONTEXT: "child" }).stdout);
  assert.equal(list.person, personName(root));
  const shown = list.items.find((i) => i.id === "plan:processes:archiver");
  assert.match(shown.stamp, /^q[0-9a-f]{16}$/);
  // Claude changes the proposal after the pane listed it
  const p = loadPlan(root);
  p.processes.find((x) => x.id === "archiver").label = "the archiver, renamed";
  assert.ok(!savePlan(root, p).error);
  const stale = cli(["inbox", "agree", "plan:processes:archiver", "--via", "pane", "--expect", shown.stamp, "--json"], { VG_DECISION_VIA: "pane" });
  assert.equal(stale.status, 1, out(stale));
  const sr = JSON.parse(stale.stdout);
  assert.equal(sr.results[0].stale, true);
  assert.match(sr.results[0].detail, /changed since it was listed/);
  assert.equal(loadPlan(root).processes.find((x) => x.id === "archiver").status, "proposed", "nothing decided");

  const fresh = buildInbox(root).find((i) => i.id === "plan:processes:archiver");
  assert.equal(fresh.stamp, itemStamp(fresh, false));
  const ok = cli(["inbox", "agree", "plan:processes:archiver", "--via", "pane", "--expect", fresh.stamp, "--json"], { VG_DECISION_VIA: "pane" });
  assert.equal(ok.status, 0, out(ok));
  assert.deepEqual(JSON.parse(ok.stdout).results.map((x) => x.ok), [true]);
  const plan = loadPlan(root);
  assert.equal(plan.processes.find((x) => x.id === "archiver").status, "agreed");
  assert.deepEqual({ by: plan.changelog.at(-1).by, who: plan.changelog.at(-1).who, via: plan.changelog.at(-1).via }, { by: "human", who: personName(root), via: "pane" });
  const gone = cli(["inbox", "agree", "plan:processes:archiver", "--via", "pane", "--expect", fresh.stamp], { VG_DECISION_VIA: "pane" });
  assert.match(out(gone), /no longer waits for a decision/);
});

test("every door records who: a terminal (or a person's own script) and the viewer", () => {
  const term = cli(["inbox", "agree", "rule-change:c2:p1"], { VG_PERSON_NO_TTY: "1" });
  assert.equal(term.status, 0, out(term));
  assert.match(term.stdout, /in a terminal\)/);
  const c2 = loadConstraints(root).find((c) => c.id === "c2");
  assert.equal(c2.text, "Requests are never deleted or rewritten");
  assert.deepEqual({ who: c2.changes.at(-1).who, via: c2.changes.at(-1).via }, { who: personName(root), via: "terminal" });
  // the viewer's door (server.ts passes via "viewer")
  assert.equal(decideInbox(root, "scope:tool:fetch", "agree", { who: "Ada", via: "viewer" }).ok, true);
  assert.deepEqual(loadArchStore(root).scopes["tool:fetch"].ratified.ratifiedBy, { who: "Ada", via: "viewer" });
  assert.equal(decideInbox(root, "groups", "agree", { who: "Ada", via: "pane" }).ok, true);
  const r = loadArchStore(root).ratified;
  assert.deepEqual({ who: r.who, via: r.via, model: r.model }, { who: "Ada", via: "pane", model: "stub" });
  assert.deepEqual(buildInbox(root), []);
});
