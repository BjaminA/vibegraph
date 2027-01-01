// GROUPS RE-FORMED FROM FACTS (2026-10-06, direction review M12). Ratified
// groups were a model's sentences and outlived their code: three new runtime
// processes sat in no group while a label still named "3 of 17 identities"
// and a port its members did not use. Fixture test/fixtures/system/
// processes_demo (a copy). Pinned: a listening process carries its port;
// processes group by the identity the code runs them as, the rest by package;
// a label says only what every member shares and is rebuilt from the members
// on every derive (`labelFrom: "facts"`); the regroup is a PENDING replace —
// gated, never over a pending draft, over ratified groups only when they
// drifted (or forced) — and ratifying it replaces the stale groups; the inbox
// offers it when the groups drifted, zero tokens.
//
//   npm run test:arch-regroup
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { regroupFromFacts } from "../src/server/arch_regroup.ts";
import { factLabel, identitiesOf } from "../src/shared/arch_fact_label.ts";
import { applyArchStore, emptyStore, loadArchStore, ratifyProposal, saveArchStore } from "../src/server/arch_store.ts";
import { archBaseline, archDrift } from "../src/server/arch_drift.ts";
import { describeRule, resolveMembers, validateRule } from "../src/shared/arch_rules.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";

let tmp, root, derived;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-regroup-"));
  root = join(tmp, "p");
  cpSync("test/fixtures/system/processes_demo", root, { recursive: true });
  const env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  derived = archModelForEnvelope(env, buildStackIndex(env, root), buildCrossingIndex(env), root, undefined, { applyStore: false });
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("a listening process carries its port; processes group by identity, then package", () => {
  assert.equal(derived.nodes.find((n) => n.id === "cluster:process:.:server").runtime.port, "8080");
  const r = regroupFromFacts(derived, emptyStore());
  // 2026-10-23: a label leads with what its members do (a listening script is a server)
  // 2026-11-03 (M-BINDINGS): each group is held by the fact it was formed on, a
  // rule, not by today's ids (the field review's "9 of 9 by id only")
  assert.deepEqual(r.groups.map((g) => [g.label, g.wraps, g.match]), [
    ["server · runs as $SVC_USER · port 8080", [], [{ kind: "cluster", runsAs: ["$SVC_USER"], port: ["8080"] }]],
    ["scripts · runs as its own identity per run", [], [{ kind: "cluster", runsAs: ["its own identity per run"] }]],
    ["scripts", [], [{ kind: "cluster", rootPrefix: "" }]],
  ]);
  assert.deepEqual(r.sizes, { "facts-id-svc-user-8080": 1, "facts-id-its-own-identity-per-run": 1, "facts-pkg": 1 });
  assert.ok(r.groups.every((g) => g.labelFrom === "facts" && g.evidence.length));
  assert.equal(r.store.proposal.mode, "replace");
  assert.match(r.lines.join("\n"), /held by: clusters, running as \$SVC_USER, on port 8080/);
});

test("held by rule: the rules hold exactly the facts' boxes; a renamed box stays; a new process joins by who it runs as; a re-run changes nothing", () => {
  const done = ratifyProposal(regroupFromFacts(derived, emptyStore()).store);
  const applied = applyArchStore(derived, done);
  const of = (m) => applied.groups.find((g) => g.wraps.includes(m))?.id;
  assert.equal(of("cluster:process:.:server"), "facts-id-svc-user-8080");
  assert.equal(of("cluster:scripts:."), "facts-pkg");
  // the box renamed by an upgrade: same facts, new id, same group
  const server = derived.nodes.find((n) => n.id === "cluster:process:.:server");
  const renamed = { ...derived, nodes: [...derived.nodes.filter((n) => n !== server), { ...server, id: "cluster:process:.:api-server" }] };
  assert.equal(applyArchStore(renamed, done).groups.find((g) => g.wraps.includes("cluster:process:.:api-server"))?.id, "facts-id-svc-user-8080");
  // a new process running as a known identity on the same port joins that group, not its package's
  const added = { ...derived, nodes: [...derived.nodes, { ...server, id: "cluster:process:tools:second", root: "tools" }] };
  assert.equal(applyArchStore(added, done).groups.find((g) => g.wraps.includes("cluster:process:tools:second"))?.id, "facts-id-svc-user-8080");
  // the refresh: over the same rules, nothing to propose, forced or not
  assert.match(regroupFromFacts(derived, done).error, /already follow the facts: nothing to change/);
  assert.match(regroupFromFacts(derived, done, { force: true }).error, /already follow the facts/);
  // and drift has no "by id only" note to make
  const withBase = { ...done, baseline: archBaseline(applyArchStore(derived, done), [], null) };
  assert.equal(archDrift(applyArchStore(derived, withBase), withBase, [], null).idOnly, undefined);
});

test("rule fields: runsAs and port validate as the code spells them; an identity rule outranks a folder rule", () => {
  assert.deepEqual(validateRule({ kind: "cluster", runsAs: ["$SVC_USER"], port: ["8080"] }).rule, { kind: "cluster", runsAs: ["$SVC_USER"], port: ["8080"] });
  assert.match(validateRule({ port: ["8080"] }).error, /a framework, role or port alone/);
  assert.match(validateRule({ runsAs: ["a\nb"] }).error, /runsAs is a list of identities/);
  assert.match(validateRule({ kind: "cluster", port: [8080] }).error, /port is a list of port numbers/);
  const server = derived.nodes.find((n) => n.id === "cluster:process:.:server");
  const m = resolveMembers([
    { id: "by-folder", wraps: [], match: [{ kind: "cluster", rootPrefix: "" }] },
    { id: "by-identity", wraps: [], match: [{ kind: "cluster", runsAs: ["$SVC_USER"] }] },
  ], { nodes: [server] });
  assert.deepEqual(m.get("by-identity").members, ["cluster:process:.:server"]);
  assert.equal(describeRule({ kind: "cluster", runsAs: ["$SVC_USER"], port: ["8080"] }), "clusters, running as $SVC_USER, on port 8080");
});

test("the gate: never over a pending draft; over ratified groups only when they drifted or a person forces it", () => {
  const ratified = { ...emptyStore(), groups: [{ id: "old", kind: "host", label: "3 of 17 identities · port 4000", wraps: ["cluster:process:.:server"] }], ratified: { at: "2026-10-01", model: "m" } };
  assert.match(regroupFromFacts(derived, ratified).error, /still match the code/);
  assert.ok(regroupFromFacts(derived, ratified, { drifted: true }).store);
  assert.ok(regroupFromFacts(derived, ratified, { force: true }).store);
  assert.match(regroupFromFacts(derived, regroupFromFacts(derived, emptyStore()).store).error, /already pending/);
});

test("ratifying replaces the stale groups; a fact label is rebuilt on every derive", () => {
  const stale = { ...emptyStore(), groups: [{ id: "old", kind: "host", label: "3 of 17 identities · port 4000", wraps: ["cluster:process:.:server"] }], ratified: { at: "2026-10-01", model: "m" } };
  const done = ratifyProposal(regroupFromFacts(derived, stale, { drifted: true }).store);
  assert.ok(!done.groups.some((g) => g.id === "old"), "the stale group is gone");
  // a stored label that no longer says the facts is not what is drawn
  done.groups[0].label = "whatever was written once";
  const drawn = applyArchStore(derived, done).groups.find((g) => g.id === done.groups[0].id);
  assert.equal(drawn.label, "server · runs as $SVC_USER · port 8080");
});

test("a box with several identities is not named after the first one found; a created identity's hand-over is not a second", () => {
  const app = { id: "cluster:web:apps/site", kind: "cluster", label: "Next.js app · apps/site", sublabel: "", family: "web", entryPoints: ["e1"],
    identity: [{ kind: "env", name: "$SITE_CONFIG_PATH", evidence: "apps/site/lib/client.ts:3 reads SITE_CONFIG_PATH" }, { kind: "env", name: "$ADMIN_USER", evidence: "apps/site/lib/admin.ts:8 reads ADMIN_USER" }] };
  assert.equal(factLabel([app]), "web app · 2 identities · package apps/site");
  const model = { nodes: [app], edges: [] };
  const g = regroupFromFacts(model, emptyStore()).groups;
  assert.deepEqual(g.map((x) => [x.kind, x.label]), [["process", "web app · 2 identities · package apps/site"]], "grouped by package, not by its first identity");
  const runner = derived.nodes.find((n) => n.id === "cluster:process:.:runner");
  assert.equal(runner.identity.length, 2, "created, then handed over in RUN_CONFIG_PATH by the same file");
  assert.deepEqual(identitiesOf(runner), ["its own identity per run"]);
});

test("the inbox offers the regroup when the groups drifted, and agreeing applies it", () => {
  saveArchStore(root, {
    ...emptyStore(),
    groups: [{ id: "old", kind: "host", label: "3 of 17 identities · port 4000", wraps: ["cluster:process:.:server"] }],
    ratified: { at: "2026-10-01T00:00:00.000Z", model: "m" },
    baseline: { at: "2026-10-01T00:00:00.000Z", clusters: ["cluster:process:.:server"], deploy: [] },
  });
  const item = buildInbox(root, { model: derived }).find((i) => i.id === "regroup");
  assert.ok(item?.decidable, "offered");
  assert.match(item.title, /zero tokens/);
  const r = decideInbox(root, "regroup", "agree", { model: derived, archBaseline: (s) => archBaseline(applyArchStore(derived, s), [], null) });
  assert.ok(r.ok, r.detail);
  const after = loadArchStore(root);
  assert.ok(!after.groups.some((g) => g.id === "old"));
  assert.ok(after.groups.every((g) => g.labelFrom === "facts"));
  assert.ok(!buildInbox(root, { model: derived }).some((i) => i.id === "regroup"), "the groups match the code again");
  assert.equal(decideInbox(root, "regroup", "reject", { model: derived }).ok, false);
});
