// Stated state re-checked against what was observed, and drift measured by
// membership (2026-10-29, src/server/host_observed.ts, host_saved.ts,
// arch_drift.ts, src/shared/arch_rules.ts, from a field review: a stated
// primary path ran through a process the host showed stopped, the proposal
// prompt had the declared processes and not the observed ones, a pending
// regroup read as "11 groups hold nothing now", and an upgrade that split a
// web app's box left the new half in no group). Synthetic records only.
//
//   npm run test:stated-recheck
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareHost, deployOf, deployStarts, hostSummaryLines } from "../src/server/host_observed.ts";
import { buildProposePrompt } from "../src/server/arch_propose.ts";
import { applyArchStore } from "../src/server/arch_store.ts";
import { archDrift } from "../src/server/arch_drift.ts";
import { resolveMembers } from "../src/shared/arch_rules.ts";

const obs = (processes, read = ["pm2"]) => ({ at: "2026-10-29T10:00:00.000Z", listeners: [], processes, sources: read.map((tool) => ({ tool, ok: true })) });
const facts = [
  { file: "mcp/ecosystem.config.cjs", line: 4, kind: "pm2-app", name: "mcp-http" },
  { file: "mcp/ecosystem.config.cjs", line: 5, kind: "exec", name: "mcp-http", detail: "build/http-server.js" },
  { file: "ecosystem.config.cjs", line: 2, kind: "pm2-app", name: "web" },
];
const stated = { primaryPath: ["web/app/page.tsx:Page", "mcp/src/http-server.ts:main"], fileOf: (id) => id.split(":")[0] };

test("a deploy knows the script it runs, and a script is its source built", () => {
  const d = deployStarts(facts);
  assert.equal(d.find((x) => x.name === "mcp-http").script, "build/http-server.js");
  assert.equal(deployOf(d, "mcp/src/http-server.ts").name, "mcp-http", "build/ is src/ built, from the deploy file's folder");
  assert.equal(deployOf([{ name: "w", file: "ops/pm2.json", line: 1, how: "an ecosystem app", script: "/srv/app/worker/dist/run.js" }], "worker/src/run.ts").name, "w", "an absolute script, by its ending");
  assert.equal(deployOf(d, "web/app/page.tsx"), undefined);
});

test("EVERY entry on the stated path is checked through the deploy that runs it", () => {
  const f = compareHost(obs([{ name: "web", manager: "pm2", status: "online", pid: 1 }]), [], deployStarts(facts), undefined, stated);
  const s = f.filter((x) => x.kind === "stated-path-stale");
  assert.equal(s.length, 1, "the second entry, not only the first");
  assert.equal(s[0].title, "the stated primary path runs through mcp-http (mcp/src/http-server.ts:main), which the host observed not running");
  assert.deepEqual(s[0].evidence.slice(0, 3), [
    "stated: mcp/src/http-server.ts:main (.vibegraph/architecture.json primaryPath)",
    "declared at mcp/ecosystem.config.cjs:4 (script build/http-server.js)",
    "observed 2026-10-29T10:00:00.000Z: pm2 lists web (online)",
  ]);
  const up = compareHost(obs([{ name: "web", manager: "pm2", status: "online" }, { name: "mcp-http", manager: "pm2", status: "online" }]), [], deployStarts(facts), undefined, stated);
  assert.equal(up.filter((x) => x.kind === "stated-path-stale").length, 0);
  const stopped = compareHost(obs([{ name: "mcp-http", manager: "pm2", status: "stopped" }]), [], deployStarts(facts), undefined, stated);
  assert.equal(stopped.filter((x) => x.kind === "stated-path-stale").length, 1, "listed but stopped is not running");
  const unread = compareHost(obs([], ["ss"]), [], deployStarts(facts), undefined, stated);
  assert.equal(unread.filter((x) => x.kind === "stated-path-stale").length, 0, "no process manager read: nothing is said");
});

test("the proposal is given what the host was observed running, beside the declared processes", () => {
  const lines = hostSummaryLines(obs([{ name: "web", manager: "pm2", status: "online" }]), deployStarts(facts));
  assert.deepEqual(lines, [
    "observed 2026-10-29T10:00:00.000Z; read: pm2 (what was not read says nothing about what runs)",
    "pm2 runs web (online)",
    "mcp-http, started by an ecosystem app at mcp/ecosystem.config.cjs:4 (script build/http-server.js), is NOT running",
  ]);
  const model = { nodes: [{ id: "cluster:web:web", kind: "cluster", label: "Web", sublabel: "", category: "frontend", source: "derived", entryPoints: [] }], edges: [], groups: [], notes: [] };
  const prompt = buildProposePrompt(model, facts, [], undefined, { host: lines });
  assert.match(prompt, /## What the host was observed running \(vibegraph host, \.vibegraph\/host\.json: one machine at one time, not citable as evidence\)\nA process observed NOT running should not start the primary path/);
  assert.match(prompt, /\n- mcp-http, started by an ecosystem app at mcp\/ecosystem\.config\.cjs:4 \(script build\/http-server\.js\), is NOT running\n/);
  assert.doesNotMatch(buildProposePrompt(model, facts, []), /observed running/, "no observation saved: no section");
});

const box = (id, extra = {}) => ({ id, kind: "cluster", label: id, sublabel: "", category: "backend", source: "derived", entryPoints: [`${id}.ts:main`], ...extra });

test("a box split from another goes where that box went, unless a group names it", () => {
  const model = { nodes: [box("app"), box("app:browser", { splitFrom: "app" }), box("api")] };
  const m = resolveMembers([{ id: "g-app", wraps: ["app"] }, { id: "g-api", wraps: ["api"] }], model);
  assert.deepEqual(m.get("g-app").members, ["app", "app:browser"]);
  assert.deepEqual(m.get("g-app").byRule, [], "it is not placed by a rule");
  const named = resolveMembers([{ id: "g-app", wraps: ["app"] }, { id: "g-tab", wraps: ["app:browser"] }], model);
  assert.deepEqual(named.get("g-app").members, ["app"]);
  const excluded = resolveMembers([{ id: "g-app", wraps: ["app"], exclude: ["app:browser"] }], model);
  assert.deepEqual(excluded.get("g-app").members, ["app"]);
});

test("drift is measured by membership: a pending replace proposal HIDES the stated groups, it does not empty them", () => {
  const model = { nodes: [box("app"), box("app:browser", { splitFrom: "app" }), box("api")], edges: [], groups: [], notes: [] };
  const groups = [
    { id: "g-app", kind: "process", label: "App", wraps: ["app"] },
    { id: "g-api", kind: "process", label: "API", wraps: ["api"], match: [{ rootPrefix: "api" }] },
    { id: "g-gone", kind: "process", label: "Gone", wraps: ["old-box"] },
  ];
  const baseline = { at: "2026-10-01T00:00:00.000Z", clusters: ["app", "api"], ungrouped: [], deploy: [], entryPoints: ["app.ts:main", "api.ts:main"], boxEntries: {} };
  const ratified = { version: "1", groups, names: {}, ratified: { at: baseline.at, model: "m" }, baseline };
  const plain = archDrift(applyArchStore(model, ratified), ratified, [], null);
  assert.deepEqual(plain.emptied, ["g-gone"]);
  assert.equal(plain.hidden, undefined);
  assert.deepEqual(plain.unplaced, [], "the split half is in its parent's group");
  assert.ok(plain.reasons.includes("1 new box split from a grouped box, in that box's group: app:browser"));
  assert.deepEqual(plain.idOnly, ["g-app", "g-gone"], "held by box id only");
  const pending = { ...ratified, proposal: { at: "2026-10-29T00:00:00.000Z", model: "facts", mode: "replace", groups: [{ id: "g-all", kind: "process", label: "All", wraps: ["app", "app:browser", "api"], evidence: [] }], names: {}, refused: [] } };
  const d = archDrift(applyArchStore(model, pending), pending, [], null);
  assert.deepEqual(d.emptied, ["g-gone"], "only the group whose box is gone is empty");
  assert.deepEqual(d.hidden, ["g-app", "g-api"]);
  assert.ok(d.reasons.includes("2 stated groups are hidden by the pending replace proposal, not emptied: g-app, g-api (decide the proposal, a person's step, then read drift again)"));
  assert.ok(!d.reasons.some((r) => /hold nothing now: g-app/.test(r)));
  // a stated start-here entry the code no longer has is drift a person must act on
  const path = { ...ratified, primaryPath: ["app.ts:main", "gone.ts:main"] };
  const p = archDrift(applyArchStore(model, path), path, [], null);
  assert.deepEqual(p.pathGone, ["gone.ts:main"]);
  assert.equal(p.level, "substantial");
  assert.ok(p.reasons.includes("the stated primary path names gone.ts:main, which is no longer an entry point: re-state the path (a person's step)"));
});
