// What the new-process sensor proposes, and when it stays quiet (2026-10-28).
//
// A field review found the sensor offering a process ratified as "Legacy
// Express HTTP server" under the id and label `index` (its entry file's
// basename), calling a script another one starts a backend, and leaving the
// port out: the cluster it read held all of it, and plan_observe.ts already
// turned the same cluster into a good item. It also ran over the whole repo
// against a plan about one part of it. Pinned: the sensor and the observed
// skeleton give a cluster ONE item (id, kind, label, entry points, how it
// runs); a stated name is that label; an agreed OUT line keeps a process off
// the cards, said in one note; a process sharing no word with the objective
// says so; a decision keyed on the old file key still counts.
//
// Fixture test/fixtures/plan/sensor_demo: two packages each running
// src/index.ts (billing on 4100, search on 4200) and an export another script
// starts.
//
//   npm run test:plan-sensor-processes
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { loadPlan, savePlan } from "../src/server/plan_store.ts";
import { applyPlanOps } from "../src/server/plan_ops.ts";
import { planSensors } from "../src/server/plan_sensors.ts";
import { observeSkeleton } from "../src/server/plan_observe.ts";
import { objectiveWords } from "../src/server/plan_reconcile.ts";
import { addScopeLine, decideScope, saveScope } from "../src/server/plan_scope_store.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";

let tmp, root, model;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-sensor-"));
  root = join(tmp, "p");
  cpSync("test/fixtures/plan/sensor_demo", root, { recursive: true });
  const r = applyPlanOps(null, [
    { op: "set-objective", text: "Invoices are issued and paid through the billing service" },
    { op: "add", section: "processes", item: { id: "payments", kind: "backend", label: "payments", serves: "takes payment for issued invoices", at: "payments/" } },
  ], "human");
  assert.ok(r.plan, r.error);
  assert.ok(!savePlan(root, r.plan).error);
  // a person named the billing box in the architecture flow
  writeFileSync(join(root, ".vibegraph", "architecture.json"), JSON.stringify({ version: "1", groups: [], names: { "cluster:scripts:billing": "Billing API" } }));
  const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  model = archModelForEnvelope(env, buildStackIndex(env, root), buildCrossingIndex(env), root, undefined, { applyStore: false });
});
after(() => rmSync(tmp, { recursive: true, force: true }));

const sensed = () => planSensors(root, loadPlan(root), { model, git: false, docs: false });
const card = (findings, cluster) => findings.find((f) => f.kind === "new-process" && f.key === `new-process:${cluster}`);

test("a card proposes the cluster's own item: package ids, the stated name, the port, the kind", () => {
  const { findings } = sensed();
  const billing = card(findings, "cluster:scripts:billing");
  const search = card(findings, "cluster:scripts:search");
  const exp = card(findings, "cluster:process:.:export");
  assert.ok(billing && search && exp, findings.map((f) => f.key).join(", "));
  // two packages each run src/index.ts: neither is called `index`
  assert.equal(billing.effects[0].item.id, "billing");
  assert.equal(search.effects[0].item.id, "search");
  // the name a person stated is the label, never the basename
  assert.equal(billing.effects[0].item.label, "Billing API");
  assert.match(billing.evidence[0], /listens on 4100; named "Billing API" in the stated architecture/);
  assert.match(billing.said, /Billing API at billing\/src\/index\.ts \(listens on 4100\)/);
  // a script another one starts is a subprocess, not a server
  assert.equal(exp.effects[0].item.kind, "subprocess");
  assert.equal(billing.effects[0].item.kind, "backend");
  assert.match(exp.effects[0].item.groundedIn, /started by ops\/start\.ts/);
  // keyed on the cluster, so a renamed file keeps its decision
  assert.equal(billing.from, "sensor:new-process:cluster:scripts:billing");
});

test("the sensor and the observed skeleton give a cluster the same item", () => {
  const { ops } = observeSkeleton(model, loadPlan(root));
  const observed = Object.fromEntries(ops.filter((o) => o.section === "processes").map((o) => [o.item.entryPoints[0], o.item]));
  for (const f of sensed().findings.filter((x) => x.kind === "new-process")) {
    const item = f.effects[0].item;
    const o = observed[item.entryPoints[0]];
    assert.ok(o, `observe proposes ${item.entryPoints[0]} too`);
    // the skeleton reads the derived map; only the stated name differs
    for (const k of ["id", "kind", "at", "serves", "entryPoints", "groundedIn"]) assert.deepEqual(item[k], o[k], `${item.id}.${k}`);
  }
});

test("a process that shares no word with the objective says so, as a guess", () => {
  const { findings } = sensed();
  assert.ok(!card(findings, "cluster:scripts:billing").evidence.some((e) => /shares no word/.test(e)), "billing is the objective's");
  assert.ok(card(findings, "cluster:scripts:search").evidence.some((e) => /shares no word with the plan's objective \(a word-match guess\)/.test(e)));
});

test("an agreed OUT line keeps a process off the cards, said in one note", () => {
  let r = addScopeLine(null, { kind: "out", text: "the catalogue search (search/) is not part of this work" }, { who: "Ben", as: "person" });
  assert.ok(r.scope, r.error);
  r = decideScope(r.scope, r.scope.lines[0].id, "agree", { who: "Ben" });
  assert.ok(r.scope, r.error);
  saveScope(root, r.scope);
  const { findings, notes } = sensed();
  assert.equal(card(findings, "cluster:scripts:search"), undefined);
  assert.ok(card(findings, "cluster:scripts:billing"), "only what the line names leaves");
  const note = notes.find((n) => n.key === "out-of-scope");
  assert.match(note.title, /^1 running process the plan does not name is out of the agreed plan scope/);
  assert.match(note.detail[0], /^Scripts · search \(search\/src\/index\.ts\), under s1/);
  assert.ok(buildInbox(root, { model, git: false }).some((i) => i.id === "drift:out-of-scope" && !i.decidable));
});

test("a decision recorded under the old file key still counts", () => {
  const exp = card(sensed().findings, "cluster:process:.:export");
  assert.ok(decideInbox(root, `sensor:${exp.key}`, "reject", { model }).ok);
  const path = join(root, ".vibegraph", "plan.json");
  const plan = JSON.parse(readFileSync(path, "utf-8"));
  const d = plan.decisions.find((x) => x.from === exp.from);
  d.from = "sensor:new-process:ops/export.ts";
  writeFileSync(path, JSON.stringify(plan, null, 2));
  assert.equal(card(sensed().findings, "cluster:process:.:export"), undefined);
});

test("a plan process that starts from the cluster's file keeps its own id: neither door proposes it again", () => {
  const r = applyPlanOps(loadPlan(root), [{ op: "add", section: "processes", item: { id: "invoices", kind: "backend", label: "invoices", serves: "issues invoices", entryPoints: ["billing/src/index.ts:module"] } }], "human");
  assert.ok(r.plan, r.error);
  assert.ok(!savePlan(root, r.plan).error);
  assert.equal(card(sensed().findings, "cluster:scripts:billing"), undefined);
  const { ops } = observeSkeleton(model, loadPlan(root));
  assert.ok(!ops.some((o) => o.section === "processes" && o.item.entryPoints[0].startsWith("billing/")), "not proposed again under `billing`");
});

test("objective words: one stem for runs and running, and iOS is a word", () => {
  const w = objectiveWords("The app runs on iOS and Android, running offline; services, service");
  for (const x of ["ios", "run", "app", "android", "offlin", "servic"]) assert.ok(w.has(x), `${x} in ${[...w].join(" ")}`);
  assert.ok(objectiveWords("the status of the classes").has("status"));
  assert.ok(objectiveWords("the status of the classes").has("class"));
});
