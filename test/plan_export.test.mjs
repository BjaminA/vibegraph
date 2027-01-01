// E5 (PLAN-M-EXPLAIN.md, 2026-12-08): the plan in the export. Fixture
// test/fixtures/plan/map_demo (3 planned processes, one not built; 3
// boundaries: b1 realised, b2 drifted, b3 not built). Pinned: the page says
// each planned item once with its plan-check verdict; a planned boundary
// speaks the edge grammar with status PLANNED; a planned boundary across two
// stated trust zones with no planned check raises the alarm; the export writes
// the section into architecture.md and, with --architecture, the overlay as
// architecture-plan.html with planned boxes dashed; a closed plan writes none.
//
//   npm run test:plan-export
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { exportKnowledge } from "../scripts/export_knowledge.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { applyArchStore, emptyStore, ratifyProposal } from "../src/server/arch_store.ts";
import { loadPlan } from "../src/server/plan_store.ts";
import { reconcilePlan } from "../src/server/plan_reconcile.ts";
import { seedArchFromPlan } from "../src/server/plan_arch_seed.ts";
import { planOnMap } from "../src/server/plan_map_md.ts";

const ROOT = "test/fixtures/plan/map_demo";
let env, stack, plan, rec, zoned;
const tmp = mkdtempSync(join(tmpdir(), "vg-plan-export-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
before(() => {
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  stack = buildStackIndex(env, ROOT);
  const derived = archModelForEnvelope(env, stack, buildCrossingIndex(env), ROOT, undefined, { applyStore: false });
  plan = loadPlan(ROOT);
  rec = reconcilePlan(plan, env, stack, ROOT);
  zoned = applyArchStore(derived, ratifyProposal(seedArchFromPlan(plan, rec, derived, emptyStore()).store));
});

test("the page: realised items on their real box, the rest planned, each with its verdict", () => {
  const { md } = planOnMap(zoned, plan, rec);
  assert.match(md, /^## The plan on the map \(PLANNED, revision 4\)/);
  assert.match(md, /Objective \(STATED\): Operators see/);
  assert.match(md, /### Realised by the code\n- Ingest API \(api\) → HTTP API \(flask\) — realised/);
  assert.match(md, /### Planned, not in the code yet\n- Dashboard \(cluster, frontend\) — not-built/);
  assert.match(md, /- b1: HTTP API \(flask\) → sqlite3 · SQL — realised \(drawn on the code's own line, its marks derived\)/);
  assert.match(md, /planned rule \(PLANNED, not a check the code shows\): p1: Only the API writes readings/);
  assert.equal(planOnMap(zoned, null, null), null);
});

test("a planned boundary speaks the edge grammar: status planned, protection and interaction from its protocol", () => {
  const { model, md } = planOnMap(zoned, plan, rec);
  const b3 = model.edges.find((e) => e.planBoundary === "b3");
  assert.equal(b3.source, "planned");
  assert.equal(b3.channels.status.value, "planned");
  assert.equal(b3.channels.status.kind, "PLANNED");
  assert.equal(b3.channels.protection.value, "none", "the plan says HTTP");
  assert.equal(b3.channels.interaction.value, "call");
  assert.match(md, /- b3: Dashboard → HTTP API \(flask\) · HTTP — not-built · carries pump_id\n {2}- status: planned/);
  assert.match(md, /opened by Dashboard/, "the opener is the box's name, not its id");
});

test("a planned boundary across two stated trust zones with no planned check raises the alarm; a planned check silences it", () => {
  const b2 = planOnMap(zoned, plan, rec).model.edges.find((e) => e.planBoundary === "b2");
  assert.match(b2.channels.alarm, /the plan crosses the trust zones .* with no planned check/);
  const guarded = { ...plan, policies: [...plan.policies, { id: "p9", text: "The forecaster authenticates to the database", why: "shared host", about: "b2", status: "agreed" }] };
  const g2 = planOnMap(zoned, guarded, reconcilePlan(guarded, env, stack, ROOT)).model.edges.find((e) => e.planBoundary === "b2");
  assert.deepEqual(g2.channels.checks.map((c) => [c.value, c.kind]), [["auth", "PLANNED"]]);
  assert.equal(g2.channels.alarm, undefined);
});

test("the export: the section in architecture.md, architecture-plan.html with --architecture, none for a closed plan", () => {
  const copy = join(tmp, "map_demo");
  cpSync(ROOT, copy, { recursive: true });
  exportKnowledge({ root: copy, out: join(copy, "k1"), commit: "test" });
  const md = readFileSync(join(copy, "k1", "architecture.md"), "utf-8");
  assert.match(md, /\n## The plan on the map \(PLANNED, revision 4\)\n/);
  assert.ok(!existsSync(join(copy, "k1", "architecture-plan.html")), "the picture is opt-in");

  exportKnowledge({ root: copy, out: join(copy, "k2"), commit: "test", architecture: true });
  assert.match(readFileSync(join(copy, "k2", "architecture.md"), "utf-8"), /## The plan on the map/);
  const html = readFileSync(join(copy, "k2", "architecture-plan.html"), "utf-8");
  assert.match(html, /the plan on the map/);
  assert.match(html, /"source":"planned"/, "the planned boxes ride the page's data");
  assert.match(html, /n\.source==="planned"\?"5 4"/, "and are drawn dashed");
  assert.ok(!readFileSync(join(copy, "k2", "architecture.html"), "utf-8").includes('"source":"planned"'), "the code's own map stays the code's");

  const p = JSON.parse(readFileSync(join(copy, ".vibegraph/plan.json"), "utf-8"));
  writeFileSync(join(copy, ".vibegraph/plan.json"), JSON.stringify({ ...p, closed: true }, null, 2));
  exportKnowledge({ root: copy, out: join(copy, "k3"), commit: "test", architecture: true });
  assert.ok(!readFileSync(join(copy, "k3", "architecture.md"), "utf-8").includes("The plan on the map"));
  assert.ok(!existsSync(join(copy, "k3", "architecture-plan.html")));
});
