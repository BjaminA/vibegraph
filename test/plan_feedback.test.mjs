// THE PLAN-FEATURE FEEDBACK (2026-12-04): fourteen items from planning a
// greenfield app on a project that holds only an unrelated integration and a
// test. Fixture test/fixtures/plan/greenfield_demo is that shape: a plan of
// six processes, three platform / db tools (one with a ratified software spec
// whose client package an unrelated integration imports), long labels,
// boundary steps, and an `at` that names a place.
//
//   npm run test:plan-feedback
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { loadPlan, savePlan, validatePlan } from "../src/server/plan_store.ts";
import { applyPlanOps } from "../src/server/plan_ops.ts";
import { reconcilePlan, atHint } from "../src/server/plan_reconcile.ts";
import { nameWords, namedLike } from "../src/server/plan_reconcile_stack.ts";
import { routeEdges } from "../src/webview/system/arch_route.ts";
import { staleQuotes } from "../src/server/plan_grounding.ts";
import { suggestEntries } from "../src/server/plan_thread_match.ts";
import { draftAsStores, fillAbout } from "../src/server/plan_draft_shape.ts";
import { planRoom } from "../src/server/plan_draft.ts";
import { censusWaiting } from "../src/server/project_direction.ts";
import { planExportMd, planExportHtml } from "../src/server/plan_export.ts";
import { planModel } from "../src/webview/system/arch_plan.ts";
import { buildArchLayout, cardHeight } from "../src/webview/system/archLayout.ts";
import { runPlan } from "../scripts/cli/plan.mjs";
import { runPlanDraft } from "../scripts/cli/plan_draft.mjs";
import { runInbox } from "../scripts/cli/inbox.mjs";
import { viewerStatus, viewerLifetime, viewEnsureText } from "../scripts/cli/view_ensure.mjs";
import { AUTONOMOUS_USAGE } from "../scripts/cli/autonomous.mjs";
import { PLAN_CAPS } from "../src/shared/plan_types.ts";
import { actAsPerson } from "./helpers/person.mjs";
// These tests act as a PERSON at the command line (scripts/cli/actor.mjs).
actAsPerson();

const FIXTURE = "test/fixtures/plan/greenfield_demo";
let env, stack, plan, tmp;
const copy = () => { const d = mkdtempSync(join(tmp, "gf-")); cpSync(FIXTURE, d, { recursive: true }); return d; };
const find = (rec, section, id) => rec.findings.find((f) => f.section === section && f.id === id);

before(() => {
  env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope;
  stack = buildStackIndex(env, FIXTURE);
  plan = loadPlan(FIXTURE);
  tmp = mkdtempSync(join(tmpdir(), "vg-planfb-"));
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("1: a spec's client package used by an unrelated integration is not 'realised'; another tool in the role is not 'drifted'", () => {
  const rec = reconcilePlan(plan, env, stack, FIXTURE);
  const cmd = find(rec, "stack", "taskrelay");
  assert.equal(cmd.verdict, "not-built", cmd.detail);
  assert.match(cmd.detail, /not used as planned: its software spec names @acme\/orbit-client/);
  assert.match(cmd.detail, /used by no planned process/);
  const wave = find(rec, "stack", "wave4");
  assert.equal(wave.verdict, "not-built", "a planned platform no code names is not built, whatever else fills the role");
  // 2026-12-07: a platform client not named like wave4 is counted, never offered as its stand-in
  assert.match(wave.detail, /the code's 2 other platform tool\(s\) are not named like this one/);
  assert.doesNotMatch(wave.detail, /orbit-client/);
  // with a planned user, only that process's files count
  const used = applyPlanOps(plan, [{ op: "update", section: "stack", id: "taskrelay", fields: { usedBy: ["p-cmd-host"] } }], "human").plan;
  const f = find(reconcilePlan(used, env, stack, FIXTURE), "stack", "taskrelay");
  assert.equal(f.verdict, "not-built");
  assert.match(f.detail, /not reached from p-cmd-host \(it has no code yet\); @acme\/orbit-client is used elsewhere \(integrations\/corp\/feed\.ts, integrations\/corp\/sync\.ts\), which is not counted/);
  assert.deepEqual(f.usedBy, ["p-cmd-host"]);
  assert.equal(f.spec.rules, 3);
  assert.equal(f.spec.core.length, 2, "the top two core rules");
  assert.equal(f.spec.unknowns.length, 1);
  assert.match(validatePlan({ ...plan, stack: [{ ...plan.stack[0], usedBy: ["p-nobody"] }] }), /usedBy/);
});

test("2: a draft's database process lands as a store; the map draws one card for the tool and its store, and says who uses each tool", () => {
  const ops = [{ op: "add", section: "processes", item: { id: "p-pg", kind: "db", label: "Postgres for the portal", serves: "posts are kept" } },
    { op: "add", section: "stack", item: { tool: "postgres", role: "db", usedBy: ["p-pg"] } }];
  const shaped = draftAsStores(plan, ops);
  assert.equal(shaped.ops[0].section, "stores");
  assert.equal(shaped.ops[0].item.kind, "database");
  assert.deepEqual(shaped.ops[0].item.reachedThrough, ["postgres"]);
  assert.ok(!shaped.ops[1].item.usedBy?.includes("p-pg"), "a store is not a user");
  assert.ok(shaped.notes.length >= 1);
  const about = fillAbout(plan, [{ op: "add", section: "policies", item: { text: "Every write goes through p-cmd-host, never p-browser", why: "x" } }]);
  assert.deepEqual(about[0].item.about, ["p-browser", "p-cmd-host"].filter((id) => about[0].item.about.includes(id)));
  assert.ok(about[0].item.about.includes("p-cmd-host"));

  const withUse = applyPlanOps(plan, [{ op: "update", section: "stack", id: "wave4", fields: { usedBy: ["p-wave"] } }], "human").plan;
  const m = planModel(withUse, reconcilePlan(withUse, env, stack, FIXTURE));
  assert.ok(!m.nodes.some((n) => n.id === "plan:tool:postgres"), "postgres is drawn on the p-postgres card, not as a second box");
  assert.match(m.nodes.find((n) => n.id === "plan:p-postgres").sublabel, /via postgres/);
  assert.ok(m.edges.some((e) => e.id === "plan:uses:p-wave>wave4" && e.from === "plan:p-wave"), "a uses edge from each usedBy process");
  assert.match(m.nodes.find((n) => n.id === "plan:tool:taskrelay").sublabel, /used by no planned process/);
  assert.ok(m.nodes.find((n) => n.id === "plan:tool:taskrelay").notes.some((x) => /^software spec: 3 rule\(s\); core: /.test(x)));
});

test("3: a planned edge's label is routed whole; a planned card's long title wraps and the card grows", () => {
  const m = planModel(plan, null);
  const laid = buildArchLayout(m, "payloads", { keepPlannedTools: true, chips: true });
  const b1 = laid.edges.find((e) => e.id === "plan:b1");
  assert.match(String(b1.data.fullLabel), /4 keys/, "the router was given the label with its keys");
  const wave = m.nodes.find((n) => n.id === "plan:p-wave");
  assert.ok(cardHeight(wave) > cardHeight({ ...wave, label: "Wave" }), "a three-line title reserves its lines");
  const real = { ...wave, source: "derived" };
  assert.equal(cardHeight(real), cardHeight({ ...real, label: "Wave" }), "a derived box keeps one line (no layout of the code's map moves)");
});

test("4 + 5: pass-through threads are counted, pivotal boxes say why, and an @-placed step lands on its box", () => {
  const placed = structuredClone(plan);
  placed.threads[1].primary[2] = "@p-wave:policy allows publish-post";
  const m = planModel(placed, null);
  const wave = m.nodes.find((n) => n.id === "plan:p-wave");
  assert.deepEqual(wave.planThrough, ["sign-in", "publish-post"]);
  assert.match(wave.planPivotal, /cut point on 2 threads/);
  assert.match(m.nodes.find((n) => n.id === "plan:p-relay").planPivotal, /cut point/);
  assert.equal(m.nodes.find((n) => n.id === "plan:p-site").planPivotal, undefined, "a box no thread crosses is not pivotal");
  const path = m.planPaths.find((p) => p.id === "publish-post");
  assert.deepEqual(path.stepsAt["plan:p-wave"], ["policy allows publish-post"]);
  assert.ok(path.nodes.includes("plan:p-postgres") && path.edges.includes("plan:b4"));
  assert.match(validatePlan({ ...placed, threads: [{ ...placed.threads[0], primary: ["@p-nowhere:x"] }] }), /p-nowhere/);
});

test("6: a rule or question may be about several items, and sits on each", () => {
  const p = applyPlanOps(plan, [{ op: "update", section: "policies", id: "p2", fields: { about: ["p-wave", "b2"] } }], "human").plan;
  assert.equal(validatePlan(p), null);
  const m = planModel(p, null);
  assert.ok(m.nodes.find((n) => n.id === "plan:p-wave").planRules.some((r) => r.startsWith("p2:")));
  assert.ok(m.edges.find((e) => e.id === "plan:b2").planRules.some((r) => r.startsWith("p2:")));
  assert.ok(!m.planUnplaced.rules.some((r) => r.startsWith("p2:")));
});

test("7: `at` null waits on its question; an `at` that names a place says to move it to `host`", () => {
  const rec = reconcilePlan(plan, env, stack, FIXTURE);
  assert.match(find(rec, "processes", "p-site").detail, /"Cloudflare" reads like where it RUNS, not a code folder: move it to `host`/);
  const p = applyPlanOps(plan, [{ op: "update", section: "processes", id: "p-postgres", fields: { at: null, host: "the Dell or a hosted machine", assumes: ["q1"] } }], "human").plan;
  const f = find(reconcilePlan(p, env, stack, FIXTURE), "processes", "p-postgres");
  assert.equal(f.verdict, "unanchored");
  assert.match(f.detail, /where its code will live is not decided yet \(q1 decides it\); runs on the Dell or a hosted machine/);
});

test("8: a batch is checked whole: every failing op is named with its field and limit; --dry-run writes nothing", () => {
  const r = applyPlanOps(plan, [
    { op: "add", section: "boundaries", item: { from: "p-browser", to: "p-relay", protocol: "x".repeat(46) } },
    { op: "add", section: "processes", item: { id: "p-x", kind: "backend", label: "y".repeat(90), serves: "z" } },
  ], "agent");
  assert.match(r.error, /refused, nothing written — 2 of 2 op\(s\) failed/);
  assert.match(r.error, /op 1 .*protocol: 46 characters, over the limit of 40/);
  assert.match(r.error, /op 2 .*label: 90 characters, over the limit of 80/);
  const root = copy();
  const before = readFileSync(join(root, ".vibegraph/plan.json"), "utf-8");
  const out = runPlan(["edit", JSON.stringify({ op: "update", section: "processes", id: "p-site", fields: { host: "Cloudflare" } }), "--dry-run", "--root", root]);
  assert.equal(out.exitCode, 0, out.text);
  assert.match(out.text, /dry run — nothing written; it would make plan rev 6/);
  assert.equal(readFileSync(join(root, ".vibegraph/plan.json"), "utf-8"), before);
  assert.match(runPlan(["help"]).text, /protocol 40/);
});

test("9: a direction draft with no room for rules is refused before spending; the census says planned rules wait", async () => {
  const root = copy();
  const full = applyPlanOps(loadPlan(root), Array.from({ length: PLAN_CAPS.policies - 2 }, (_, i) => ({ op: "add", section: "policies", item: { text: `rule ${i}`, why: "test" } })), "human").plan;
  assert.equal(savePlan(root, full).error, undefined);
  assert.equal(planRoom(full).policies, 0);
  const r = await runPlanDraft(["--direction", "--root", root]);
  assert.equal(r.exitCode, 1);
  assert.match(r.text, /refused before spending: the plan holds \d+ rules \(the cap\)/);
  assert.match(censusWaiting(root), /proposed/);
});

test("10: a reworded item's quote is flagged; a software: source is checked against its saved pages", () => {
  const root = copy();
  const p0 = loadPlan(root);
  // b3's quote is not in the taskrelay spec's saved page
  assert.equal(staleQuotes(p0, root).find((q) => q.id === "b3")?.state, "moved");
  const quoted = applyPlanOps(p0, [{ op: "update", section: "boundaries", id: "b3", fields: { groundedIn: "the node checks the caller's credential against its policy" } }], "human").plan;
  assert.equal(staleQuotes(quoted, root).find((q) => q.id === "b3"), undefined, "a quote on the saved page passes");
  const edited = applyPlanOps(quoted, [{ op: "update", section: "boundaries", id: "b3", fields: { protocol: "CommandSocket v2" } }], "human").plan;
  assert.equal(staleQuotes(edited, root).find((q) => q.id === "b3")?.state, "edited");
  rmSync(join(root, ".vibegraph/software"), { recursive: true, force: true });
  assert.equal(staleQuotes(p0, root).find((q) => q.id === "b3")?.state, "gone");
});

test("11: a greenfield thread is offered no unrelated entry point and no test", () => {
  const eps = env.entryPoints;
  assert.ok(eps.length > 0, "the fixture has entry points to be wrongly suggested");
  for (const t of plan.threads) assert.deepEqual(suggestEntries(t, plan, eps), [], t.id);
});

// 2026-12-08: with autonomous mode on, plan items land agreed; the inbox
// grouping is the mode-off view (the default), where proposals wait
test("12: no plan → a ready `plan init`; the autonomous help says where plan items land; the inbox groups plan proposals", async () => {
  const root = mkdtempSync(join(tmp, "noplan-"));
  writeFileSync(join(root, "README.md"), "# Portal\n\nCompanies on the map sign in and publish posts, with identity held by a Wave.\n");
  const r = await runPlanDraft(["--from", "README.md", "--root", root]);
  assert.equal(r.exitCode, 1);
  assert.match(r.text, /vibegraph plan init "Companies on the map sign in and publish posts, with identity held by a Wave\."/);
  assert.match(AUTONOMOUS_USAGE, /off until you turn it on/);
  assert.match(AUTONOMOUS_USAGE, /plan items\s+land AGREED/);
  assert.match(AUTONOMOUS_USAGE, /The plan is the\s+agent's too: its objective/);
  const inbox = await runInbox(["--root", copy()]);
  assert.match(inbox.text, /• plan: \d+ proposals → `vibegraph-knowledge plan review`/);
  assert.ok(!/^• plan:processes:/m.test(inbox.text), "each proposal is not a line of its own");
});

test("13: `plan export` writes one page to share, Markdown or HTML", () => {
  const md = planExportMd(plan, null, new Date("2026-12-04"));
  assert.match(md, /^# Plan: Companies on the map/);
  assert.match(md, /\| p-wave \| Wave4 host: DIDs/);
  assert.match(md, /publish-post \(on p-browser\): b1:submit → b2:forward →/);
  assert.match(planExportHtml(plan, null), /<table>/);
  const root = copy();
  const out = runPlan(["export", "--md", "--out", join(root, "docs/plan.md"), "--root", root]);
  assert.equal(out.exitCode, 0, out.text);
  assert.ok(existsSync(join(root, "docs/plan.md")));
});

test("14: `view --status` says whether a viewer runs; a started one says how long it lives", async () => {
  const s = await viewerStatus({ target: mkdtempSync(join(tmp, "noview-")), port: "4790" });
  assert.equal(s.exitCode, 1);
  assert.match(viewEnsureText(s, false, "status"), /^not running/);
  assert.match(viewerLifetime({ kind: "wsl" }), /wsl --shutdown/);
  assert.match(viewEnsureText({ ok: true, info: { started: true, detached: true, url: "http://127.0.0.1:4200" } }, false, "ensure"), /runs until `view --stop`/);
});

// THE ADDENDUM (2026-12-07): the same items re-checked on the real plan (rev 30).
test("addendum: related tools by name, a test thread offered tests, a path with a note, whole planned labels, a label on other lines drawn above them", () => {
  // 1: only a same-role tool NAMED like the planned one is offered as its stand-in
  assert.ok(namedLike(nameWords(["wave4"]), nameWords(["@wavehub/wave-client-web"])), "wave4 ~ wavehub");
  assert.ok(namedLike(nameWords(["wave-sqlite"]), nameWords(["sqlite3"])));
  assert.ok(!namedLike(nameWords(["taskrelay"]), nameWords(["gh"])), "an unrelated CLI is not offered");
  assert.ok(!namedLike(nameWords(["acme-client"]), nameWords(["other-client"])), "generic words do not relate two tools");
  // 11: a test thread is offered only tests, by a word of its id, wherever the tests sit
  const p = { processes: [{ id: "p-x", at: "src/portal" }] };
  const eps = [{ id: "src/portal/store.py:StoreContract", kind: "cli" }, { id: "tools/test_store.py:test_store_roundtrip", kind: "test" }, { id: "tools/test_misc.py:test_other", kind: "test" }];
  assert.deepEqual(suggestEntries({ id: "store_contract_suite", entry: "test", process: "p-x", primary: ["store contract passes"] }, p, eps), ["tools/test_store.py:test_store_roundtrip"]);
  // 7: a path with a note after it keeps the path; a place moves to `host`
  assert.match(atHint("ui/ (the portal views)"), /path with a note after it: set `at` to "ui\/"/);
  assert.match(atHint("Cloudflare"), /reads like where it RUNS/);
  // 3: every planned label in the fixture is routed whole, on no card
  const laid = buildArchLayout(planModel(plan, null), "overview", { keepPlannedTools: true, chips: true });
  for (const e of laid.edges) assert.ok(e.data.labelClear && !String(e.label).endsWith("…"), `${e.id}: ${e.label}`);
  // 3: three edges leaving one card side by side: a label with no stretch of
  // its own clear of the others is marked, and drawn above them
  const boxes = [{ id: "a", x: 0, y: 0, w: 200, h: 80, col: 0 }, { id: "b", x: 300, y: 0, w: 200, h: 80, col: 1 }, { id: "c", x: 300, y: 120, w: 200, h: 80, col: 1 }, { id: "d", x: 300, y: 240, w: 200, h: 80, col: 1 }];
  const edges = ["b", "c", "d"].map((t) => ({ id: `a>${t}`, from: "a", to: t, labelW: 90, labelH: 18 }));
  const out = routeEdges(boxes, edges, { spreadPorts: true, portBand: (b) => ({ top: b.y, bottom: b.y + b.h }), gapAfterLast: 48 });
  for (const [id, o] of out) if (o.labelOverLine) assert.ok(o.label && o.labelClear, id);
});
