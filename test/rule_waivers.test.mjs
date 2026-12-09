// A rule waived at one site, bound to a test (2026-10-23, from a field review:
// a good rule met a defensible exception, and the only choices were dropping
// the rule or living with a permanent violation). The waiver names one
// offender `check` reports, the person's reason and a test; while the test's
// content and the named dependency versions are unchanged the site reads as
// waived, and when either moves the site is reported again, saying why.
//
//   npm run test:rule-waivers
import { actAsPerson } from "./helpers/person.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, appendFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConstraints, saveConstraints } from "../src/server/constraint_store.ts";
import { checkStatedRules } from "../src/server/constraint_report.ts";
import { runConstraints } from "../scripts/cli/constraints.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { loadEnvelope } from "../scripts/quality_check.mjs";

const FIX = join(import.meta.dirname, "fixtures", "rules", "waiver_demo");
const C1 = { id: "c1", kind: "invariant", text: "Only store.py runs raw queries; the rest go through its helpers", scope: { all: true }, source: "human", createdAt: "2026-10-23T00:00:00Z",
  check: { rule: "callers-only", target: "raw_query", files: ["store.py"] } };
let root;
before(() => {
  actAsPerson();
  root = mkdtempSync(join(tmpdir(), "vg-waive-"));
  cpSync(FIX, root, { recursive: true });
  mkdirSync(join(root, ".vibegraph"));
  writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [C1] }));
});
after(() => rmSync(root, { recursive: true, force: true }));

const row = () => {
  const { envelope } = loadEnvelope(root, null, {});
  return checkStatedRules({ envelope, root, constraints: loadConstraints(root) }).results.find((r) => r.id === "c1");
};
const waive = (values) => runConstraints({ root, sub: "waive", id: "c1", values, pipeline: {} });
let site;

test("the rule is violated at the one site that bypasses the store", () => {
  const r = row();
  assert.equal(r.verdict, "violated");
  assert.equal(r.offenders.length, 1);
  assert.match(r.offenders[0], /^app\.py:/);
  site = r.offenders[0];
});

test("a waiver is refused without a reason, a test that exists, or a site the rule names", () => {
  assert.match(waive({ at: site, test: "tests/test_health.py" }).messages[0], /--reason/);
  assert.match(waive({ at: site, reason: "the documented health probe has no helper" }).messages[0], /--test/);
  assert.match(waive({ at: site, reason: "the documented health probe has no helper", test: "tests/nope.py" }).messages[0], /does not exist/);
  assert.match(waive({ at: "store.py:module/get_user.fn", reason: "the documented health probe has no helper", test: "tests/test_health.py" }).messages[0], /not an offender of c1 today \(its offenders: app\.py:/);
  assert.match(waive({ at: site, reason: "the documented health probe has no helper", test: "tests/test_health.py", dep: "left-pad" }).messages[0], /left-pad has no version/);
  assert.equal(loadConstraints(root)[0].waivers, undefined, "nothing stored by a refusal");
});

test("waived while the pin holds: the rule passes and says which site and why", () => {
  const r = waive({ at: site, reason: "the documented health probe has no helper", test: "tests/test_health.py", dep: "requests" });
  assert.equal(r.exitCode, 0, r.messages.join("\n"));
  assert.match(r.lines.join("\n"), /pinned by tests\/test_health\.py and requests ==2\.31\.0/);
  const w = loadConstraints(root)[0].waivers[0];
  assert.deepEqual({ at: w.at, test: w.test, deps: w.pin.deps }, { at: site, test: "tests/test_health.py", deps: { requests: "==2.31.0" } });
  assert.equal(loadConstraints(root)[0].changes.at(-1).field, "waivers", "recorded in the rule's history");
  const after = row();
  assert.equal(after.verdict, "pass");
  assert.deepEqual(after.offenders, []);
  assert.match(after.reason, /waived at app\.py:.*: the documented health probe has no helper \(pinned by tests\/test_health\.py\)/);
  assert.match(runConstraints({ root, sub: "list", values: {} }).lines.join("\n"), /waived at app\.py:.*pinned by tests\/test_health\.py \+ requests ==2\.31\.0/);
});

test("the test changing reopens the site until it is re-confirmed", () => {
  appendFileSync(join(root, "tests", "test_health.py"), "\n\ndef test_more():\n    assert True\n");
  const r = row();
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, [site]);
  assert.match(r.reason, /the waiver at app\.py:.* needs re-confirming: its test tests\/test_health\.py changed since the waiver/);
  assert.equal(waive({ at: site, reason: "re-read the probe test: still the documented constant query", test: "tests/test_health.py", dep: "requests" }).exitCode, 0, "a reopened site can be waived again");
  assert.equal(row().verdict, "pass");
  assert.equal(loadConstraints(root)[0].waivers.length, 1, "replaced, not doubled");
});

test("a pinned dependency moving reopens it too", () => {
  writeFileSync(join(root, "requirements.txt"), "requests==2.32.0\n");
  const r = row();
  assert.equal(r.verdict, "violated");
  assert.match(r.reason, /requests moved from ==2\.31\.0 to ==2\.32\.0/);
  writeFileSync(join(root, "requirements.txt"), "requests==2.31.0\n");
  assert.equal(row().verdict, "pass");
});

test("a waiver survives a save by code that does not touch it, and unwaive takes it away", () => {
  const list = loadConstraints(root);
  saveConstraints(root, list);
  assert.equal(JSON.parse(readFileSync(join(root, ".vibegraph", "constraints.json"), "utf-8")).constraints[0].waivers.length, 1);
  assert.match(runConstraints({ root, sub: "unwaive", id: "c1", values: { at: "elsewhere" } }).messages[0], /no waiver at elsewhere/);
  assert.equal(runConstraints({ root, sub: "unwaive", id: "c1", values: { at: site } }).exitCode, 0);
  assert.equal(loadConstraints(root)[0].waivers, undefined);
  assert.equal(row().verdict, "violated");
});

test("waiving is a person's step; taking a waiver away is not", () => {
  assert.equal(personOnlyStep("constraints", ["waive", "c1"]), "constraints waive");
  assert.equal(personOnlyStep("constraints", ["unwaive", "c1"]), null);
});
