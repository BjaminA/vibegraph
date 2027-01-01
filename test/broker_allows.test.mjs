// M-BROKER.3 (2026-11-02) — `broker-allows`: a platform service that starts
// the command a client hands it allow-lists by NAME, so a rule says which
// names it may be handed, and the check reads what the code hands it from the
// map's broker box. Run through checkStatedRules, the path `check` and the
// Rules panel share. Fixture test/fixtures/arch/broker_demo.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { checkStatedRules } from "../src/server/constraint_report.ts";
import { loadConstraints, validateConstraintInput } from "../src/server/constraint_store.ts";
import { checkBrokerAllows, isBrokerAllowsCheck } from "../src/server/broker_allows.ts";
import { verbMayGate } from "../src/server/quality/standings.ts";
import { irrelevantCheck } from "../src/server/check_relevance.ts";

const ROOT = "test/fixtures/arch/broker_demo";
const env = buildPolyglotEnvelope(ROOT).envelope;
const run = (constraints) => checkStatedRules({ envelope: env, root: ROOT, constraints });
const rule = (check) => ({ id: "t1", kind: "invariant", text: "what the relay may be handed", scope: { all: true }, source: "human", createdAt: "2026-11-02T00:00:00.000Z", check });

test("violated: the page that hands the relay `bash`, by file and line; the stated rule in the fixture reads the same", () => {
  const stated = run(loadConstraints(ROOT)).results.find((r) => r.id === "c3");
  assert.equal(stated?.verdict, "violated");
  assert.deepEqual(stated.offenders, ["web/app/admin/page.tsx:5"]);
  assert.match(stated.reason, /hand @acme `bash`, not in the allowed `tool-public`, `tool-metered`/);
  assert.equal(stated.described, "@acme is handed only tool-public, tool-metered");
});

test("every name it can be handed is listed: the rule names the broker by its scope, its box or a client; an unread site keeps it unverifiable", () => {
  for (const broker of ["@acme", "broker:@acme", "@acme/relay-grpc"]) {
    const r = run([rule({ rule: "broker-allows", broker, commands: ["tool-public", "tool-metered", "bash"] })]).results[0];
    // M-BROKER.5: the digest page's helper can hand only listed names; the
    // cache list in lib/freshness.ts no reading reaches (test:broker-readings
    // agrees a reading that it hands nothing, and the rule passes)
    assert.equal(r.verdict, "unverifiable", broker);
    assert.match(r.reason, /every name the code or an agreed reading shows is allowed, but 1 site\(s\) hand it a name this reading does not see .*web\/lib\/freshness\.ts:2/);
  }
});

test("unverifiable, never a pass: a broker no hop reaches, a name the code computes", () => {
  const none = run([rule({ rule: "broker-allows", broker: "@other", commands: ["x"] })]).results[0];
  assert.equal(none.verdict, "unverifiable");
  assert.match(none.reason, /no command hop reaches a broker @other/);
  const box = { id: "broker:@acme", kind: "broker", commandSites: [{ command: "tool-public", file: "a.ts", line: 3 }, { command: null, file: "b.ts", line: 9 }] };
  const r = checkBrokerAllows({ archModel: { nodes: [box] } }, { rule: "broker-allows", broker: "@acme", commands: ["tool-public"] });
  assert.equal(r.verdict, "unverifiable");
  assert.match(r.reason, /1 site\(s\) hand it a name this reading does not see \(computed, or built inside a helper\): b\.ts:9/);
  assert.equal(checkBrokerAllows({ archModel: null }, { rule: "broker-allows", broker: "@acme", commands: ["x"] }).verdict, "unverifiable");
  // M-BROKER.5, measured: what a site CAN be handed is said with its
  // condition, a helper's computed branch and an agreed conditional reading alike
  const said = checkBrokerAllows({ archModel: { nodes: [{
    id: "broker:@acme",
    commandSites: [{ command: null, file: "c.ts", line: 4, helper: "lib/cmd.ts:build" }, { command: null, file: "bench.mjs", line: 2 }],
    commandHelpers: [{ helper: "lib/cmd.ts:build", options: [{ name: null, expr: "tiered(key)", when: "RUN_PATH", env: ["RUN_PATH"], at: "lib/cmd.ts:5" }, { name: "bash", expr: '"bash"', when: "otherwise (none of: RUN_PATH)", env: ["RUN_PATH"], at: "lib/cmd.ts:7" }] }],
    commandClaims: [{ id: "k9", about: "bench.mjs:2", name: "bash", when: "RUN_PATH unset", status: "ratified" }, { id: "k8", about: "bench.mjs:2", name: "tool-run", when: "RUN_PATH set", status: "ratified" }],
  }] } }, { rule: "broker-allows", broker: "@acme", commands: ["tool-run"] });
  assert.equal(said.verdict, "unverifiable");
  assert.match(said.reason, /1 site\(s\) through lib\/cmd\.ts:build can hand the computed `tiered\(key\)` when RUN_PATH \[RUN_PATH\]; `bash` when otherwise \(none of: RUN_PATH\) \[RUN_PATH\]/);
  assert.match(said.reason, /1 site\(s\) at bench\.mjs:2 can hand `bash` when RUN_PATH unset \(agreed reading k9\)/);
});

test("a malformed check is refused at the boundary; the verb is advice until calibrated; a drafted one must be about its rule", () => {
  assert.ok(isBrokerAllowsCheck({ rule: "broker-allows", broker: "@acme", commands: ["a"] }));
  for (const bad of [{ rule: "broker-allows", broker: "", commands: ["a"] }, { rule: "broker-allows", broker: "@acme", commands: [] }, { rule: "broker-allows", broker: "@acme", commands: [""] }, { rule: "broker-allows", commands: ["a"] }]) {
    assert.ok(!isBrokerAllowsCheck(bad), JSON.stringify(bad));
  }
  assert.ok(validateConstraintInput({ kind: "invariant", text: "t", scope: { all: true }, source: "human", check: { rule: "broker-allows", broker: "@acme", commands: ["a"] } }).ok);
  assert.equal(verbMayGate("broker-allows"), false);
  assert.match(irrelevantCheck({ rule: "broker-allows", broker: "@zeta", commands: ["a"] }, ["only the relay may run reports"]) ?? "", /@zeta/);
});
