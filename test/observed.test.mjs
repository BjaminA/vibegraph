// E6 (PLAN-M-EXPLAIN.md, 2026-12-08): dated observations of a live system.
// Pinned: a record keeps its fact, command, result and date; 30 days on it
// reads OLD (the proposal's acceptance test 4) and never current; a
// credential-shaped line is refused (the file is committed); removing one is a
// person's step; who recorded it is said; a current observation about a
// planned boundary draws it OBSERVED, an old one leaves it planned; the export
// writes observed.md and the plan section says the line is observed.
//
//   npm run test:observed
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ageOf, loadObserved, observationLine, recordObservation, saveObserved } from "../src/server/observed_store.ts";
import { runObserve } from "../scripts/cli/observe.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { withObserved } from "../src/server/observed_map.ts";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";

const tmp = mkdtempSync(join(tmpdir(), "vg-observed-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const T = new Date("2026-12-08T10:00:00Z");
const days = (n) => new Date(T.getTime() + n * 86_400_000);
const empty = { version: 1, observations: [] };
const PORTAL = { fact: "the portal Wave answers on 42932", command: "curl -s -o /dev/null -w %{http_code} http://dell:42932/", result: "200" };

test("a record keeps what was run, what came back and when; 30 days on it is OLD, never current", () => {
  const r = recordObservation(empty, PORTAL, { by: "human" }, T);
  assert.equal(r.observation.id, "o1");
  assert.equal(r.observation.at, T.toISOString());
  assert.equal(r.observation.lifetimeHours, 24 * 7, "a week unless said");
  assert.equal(ageOf(r.observation, days(2)).old, false);
  const later = ageOf(r.observation, days(30));
  assert.equal(later.old, true);
  assert.equal(later.words, "30 days ago");
  assert.match(observationLine(r.observation, days(30)), /^o1 OBSERVED \(OLD: past its 7 days lifetime, not current\): the portal Wave answers on 42932 — `curl .*` → 200 \(2026-12-08 10:00 UTC, 30 days ago; by a person\)$/);
  assert.doesNotMatch(observationLine(r.observation, days(1)), /OLD/);
  const two = recordObservation(r.file, { ...PORTAL, lifetime: "12h" }, { by: "agent" }, T);
  assert.equal(two.observation.id, "o2");
  assert.equal(ageOf(two.observation, days(1)).old, true, "12 hours is 12 hours");
});

test("refused: a credential, a date in the future, a lifetime that is not one", () => {
  for (const command of ["curl -H 'Authorization: Bearer abcdefghijklmnop1234' https://x", "psql postgres://app:hunter22@db/app", "export OPENAI_API_KEY=sk-abcdefghijklmnopqrstu"]) {
    assert.match(recordObservation(empty, { ...PORTAL, command }, { by: "agent" }, T).error, /looks like it holds a credential/, command);
  }
  assert.match(recordObservation(empty, { ...PORTAL, result: "token=abc123secret" }, { by: "agent" }, T).error, /result looks like/);
  assert.match(recordObservation(empty, { ...PORTAL, at: days(2).toISOString() }, { by: "human" }, T).error, /future/);
  assert.match(recordObservation(empty, { ...PORTAL, lifetime: "soon" }, { by: "human" }, T).error, /not a number of hours/);
  assert.match(recordObservation(empty, { ...PORTAL, fact: "a\nb" }, { by: "human" }, T).error, /one line/);
});

test("the CLI: record, list with ages, remove is a person's step, a model's record says so", () => {
  const root = join(tmp, "cli");
  const rec = runObserve(["record", "relay", "link", "online", "--command", "wave status /connection/wavehub.test", "--result", "online", "--about", "b3", "--root", root], { env: { NODE_TEST_CONTEXT: "1" }, now: T });
  assert.equal(rec.exitCode, 0, rec.text);
  assert.match(rec.text, /recorded o1 OBSERVED: relay link online/);
  assert.equal(loadObserved(root).observations[0].by, "human");
  const byModel = runObserve(["record", "relay up", "--command", "wave ping", "--result", "ok", "--root", root], { env: { CLAUDECODE: "1" }, now: T });
  assert.equal(loadObserved(root).observations[1].by, "agent");
  assert.match(byModel.text, /by a model session/);
  assert.match(runObserve(["list", "--root", root], { now: days(30) }).text, /o1 OBSERVED \(OLD/);
  assert.equal(JSON.parse(runObserve(["list", "--json", "--root", root], { now: T }).text).observations[0].age.old, false);
  assert.equal(personOnlyStep("observe", ["remove", "o1"]), "observe remove");
  assert.equal(personOnlyStep("observe", ["record", "x"]), null, "recording is anyone's");
  assert.equal(runObserve(["remove", "o1", "--root", root]).exitCode, 0);
  assert.deepEqual(loadObserved(root).observations.map((o) => o.id), ["o2"]);
  assert.equal(runObserve(["record", "--root", root]).exitCode, 2);
});

test("on the map: a current observation draws a planned line OBSERVED; an old one leaves it planned; a built line keeps its status", () => {
  const ch = (status) => ({ status: { value: status, kind: status === "built" ? "DERIVED" : "PLANNED", evidence: "x" }, interaction: { value: "call", kind: "PLANNED", evidence: "x", opener: "a" }, checks: [] });
  const model = { version: "1", nodes: [], groups: [], unplaced: {}, edges: [
    { id: "plan:b3", from: "a", to: "b", planBoundary: "b3", channels: ch("planned") },
    { id: "e:x", from: "a", to: "b", channels: ch("built") },
  ] };
  const file = recordObservation(recordObservation(empty, { ...PORTAL, about: "b3" }, { by: "human" }, T).file, { ...PORTAL, about: "e:x" }, { by: "human" }, T).file;
  const now = withObserved(model, file, days(1));
  assert.equal(now.edges[0].channels.status.value, "observed");
  assert.equal(now.edges[0].channels.status.kind, "OBSERVED");
  assert.match(now.edges[0].channels.status.evidence, /planned, and seen running: o1 OBSERVED/);
  assert.equal(now.edges[1].channels.status.value, "built");
  assert.equal(withObserved(model, file, days(30)).edges[0].channels.status.value, "planned", "an OLD observation changes nothing");
});

test("the export: observed.md, and the plan section says the planned line was seen running", () => {
  const copy = join(tmp, "map_demo");
  cpSync("test/fixtures/plan/map_demo", copy, { recursive: true });
  const now = new Date();
  saveObserved(copy, recordObservation(empty, { fact: "the dashboard reaches the API", command: "curl http://localhost:8080/forecasts", result: "200, 4 rows", about: "b3" }, { by: "human" }, now).file);
  exportKnowledge({ root: copy, out: join(copy, "k"), commit: "test" });
  assert.match(readFileSync(join(copy, "k", "observed.md"), "utf-8"), /- o1 OBSERVED: the dashboard reaches the API/);
  assert.match(readFileSync(join(copy, "k", "architecture.md"), "utf-8"), /- b3: Dashboard → .*\n {2}- status: observed running, not in the code \(OBSERVED: planned, and seen running: o1/);
  assert.match(readFileSync(join(copy, "k", "README.md"), "utf-8"), /\*\*Live state, observed:\*\* `observed.md`/);
  exportKnowledge({ root: "test/fixtures/plan/map_demo", out: join(tmp, "none"), commit: "test" });
  assert.ok(!existsSync(join(tmp, "none", "observed.md")), "no observations, no page");
});
