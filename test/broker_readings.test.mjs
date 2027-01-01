// M-BROKER.5 (2026-11-02) — what a broker is handed where the code does not
// show the name. Measured on a real project: 40 of 44 such sites handed a
// script path to ONE helper that builds the command, and which command it
// builds was decided by an environment variable where the app is deployed.
// The helper is read deterministically (its returns, each under its
// condition); which condition holds, and what an unread site hands, is a
// reading Claude proposes as a `hands` claim, citing lines, and a person
// agrees. Run on a copy of test/fixtures/arch/broker_demo (claims are written).
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { commandOfReturn } from "../src/server/broker_helpers.ts";
import { proposeHandsClaim } from "../src/server/broker_claims.ts";
import { decideClaim, liveClaims, claimLabel } from "../src/server/claim_store.ts";
import { linesReader } from "../src/server/node_scope.ts";
import { checkBrokerAllows } from "../src/server/broker_allows.ts";
import { runBrokers } from "../scripts/cli/brokers.mjs";

let root;
const B = "broker:@acme";
const HELPER = "web/lib/commands.ts:buildCommand";
const model = () => { const env = buildPolyglotEnvelope(root).envelope; return archModelForEnvelope(env, buildStackIndex(env, root), buildCrossingIndex(env), root); };
const box = (m) => m.nodes.find((n) => n.id === B);
const allows = (m, commands) => checkBrokerAllows({ archModel: m }, { rule: "broker-allows", broker: "@acme", commands });
const propose = (m, input) => proposeHandsClaim(root, m, linesReader(root), { subject: B, by: "agent", cites: [], ...input });

before(() => { root = mkdtempSync(join(tmpdir(), "vg-broker-")); cpSync("test/fixtures/arch/broker_demo", root, { recursive: true }); });
after(() => rmSync(root, { recursive: true, force: true }));

test("a returned command, by shape: a string, an argv array's head, an object's cmd; anything else is not a command", () => {
  assert.deepEqual(commandOfReturn('return { cmd: "bash", args };'), { name: "bash", expr: '"bash"', shaped: true });
  assert.deepEqual(commandOfReturn("{ cmd: pathFor(key, args), args: [key] }"), { name: null, expr: "pathFor(key, args)", shaped: true });
  assert.equal(commandOfReturn('["tool-public", target]').name, "tool-public");
  assert.equal(commandOfReturn('"tool-metered"').name, "tool-metered");
  assert.equal(commandOfReturn("{ zipPath: trimmed }").shaped, false, "a parsed result is not a command: its helper is not the builder");
});

test("the helper that builds a command, read from its returns: each name under its condition, the variable it reads", () => {
  const b = box(model());
  // 2026-11-03 (M-BINDINGS): the count says how many sites it was read at (the cache list is the one unread)
  assert.equal(b.sublabel, "command broker · 2 callers · 3 commands at 5 of 6 sites · 1 helper · 3 clients");
  assert.deepEqual(b.commandHelpers.map((h) => [h.helper, h.at, h.sites]), [[HELPER, "web/lib/commands.ts:6", 1]]);
  assert.deepEqual(b.commandHelpers[0].options.map((o) => [o.name, o.when, o.env, o.at]), [
    ["tool-public", "RUN_PATH", ["RELAY_RUN_PATH"], "web/lib/commands.ts:8"],
    ["bash", "otherwise (none of: RUN_PATH)", ["RELAY_RUN_PATH"], "web/lib/commands.ts:10"],
  ]);
  assert.deepEqual(b.commandSites.filter((s) => s.command === null && !s.helper).map((s) => `${s.file}:${s.line}`), ["web/lib/freshness.ts:2"], "a list of script names kept for a cache is a site no reading reaches");
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(JSON.parse(readFileSync("schemas/arch_model.schema.json", "utf8")));
  assert.ok(validate(model()), JSON.stringify(validate.errors?.slice(0, 3)));
});

test("before any reading: a name possible only under a condition is said, never a violation; an unread site is unverifiable", () => {
  const m = model();
  const open = allows(m, ["tool-public", "tool-metered", "bash"]);
  assert.equal(open.verdict, "unverifiable");
  assert.match(open.reason, /1 site\(s\) hand it a name this reading does not see .*web\/lib\/freshness\.ts:2/);
  const strict = allows(m, ["tool-public", "tool-metered"]);
  assert.equal(strict.verdict, "violated");
  assert.deepEqual(strict.offenders, ["web/app/admin/page.tsx:5"], "only the page that hands it bash unconditionally");
  assert.match(strict.reason, /1 site\(s\) through web\/lib\/commands\.ts:buildCommand can hand `bash` when otherwise \(none of: RUN_PATH\) \[RELAY_RUN_PATH\]/);
});

test("a reading is checked before it is stored: a broker, one of its helpers or unread sites, a name the code allows, cited lines", () => {
  const m = model();
  assert.match(propose(m, { subject: "cluster:web:web", object: "bash", helper: HELPER, cites: ["web/lib/commands.ts:2"] }).reasons.join(), /not a broker box/);
  assert.match(propose(m, { object: "tool-metered", helper: HELPER, cites: ["web/lib/commands.ts:2"] }).reasons.join(), /hands only `tool-public`, `bash`/);
  assert.match(propose(m, { object: "bash", helper: "web/lib/relay.ts:send", cites: ["web/lib/commands.ts:2"] }).reasons.join(), /not a helper that builds/);
  assert.match(propose(m, { object: "none", site: "web/app/admin/page.tsx:5", cites: ["web/lib/freshness.ts:1"] }).reasons.join(), /not one of this broker's unread sites/);
  assert.match(propose(m, { object: "bash", helper: HELPER }).reasons.join(), /cites at least one line/);
  assert.match(propose(m, { object: "bash", helper: HELPER, cites: ["web/lib/commands.ts:99"] }).reasons.join(), /does not exist/);
});

test("agreed readings settle the verdict, a proposed one counts for nothing, and an edit to a cited line makes a reading stale", () => {
  let m = model();
  const ships = propose(m, { object: "bash", helper: HELPER, when: "RELAY_RUN_PATH unset", ships: true, cites: ["web/lib/commands.ts:2", "web/lib/commands.ts:10"], why: "the comment says the unset variable is what ships" });
  const none = propose(m, { object: "none", site: "web/lib/freshness.ts:2", cites: ["web/lib/freshness.ts:1"], why: "a list of names a page may refresh" });
  assert.ok(ships.ok && none.ok, [...ships.reasons, ...none.reasons].join("; "));
  assert.equal(claimLabel(ships.claim), `${ships.claim.id}: ${B} is handed \`bash\` at ${HELPER} when RELAY_RUN_PATH unset, in the configuration that runs`);
  m = model();
  assert.deepEqual(box(m).commandClaims.map((k) => [k.about, k.name, k.status]), [[HELPER, "bash", "proposed"], ["web/lib/freshness.ts:2", "none", "proposed"]]);
  assert.equal(allows(m, ["tool-public", "tool-metered", "bash"]).verdict, "unverifiable", "a proposed reading counts for nothing");
  decideClaim(root, ships.claim.id, "agree", "Ben");
  decideClaim(root, none.claim.id, "agree", "Ben");
  assert.equal(liveClaims(root, linesReader(root)).length, 0, "a broker reading never joins the zone claims");
  m = model();
  const open = allows(m, ["tool-public", "tool-metered", "bash"]);
  assert.equal(open.verdict, "pass");
  assert.match(open.reason, /1 hand it no command, per an agreed reading\); agreed readings used: k1, k2/);
  const strict = allows(m, ["tool-public", "tool-metered"]);
  assert.deepEqual(strict.offenders, ["web/app/admin/page.tsx:5", "web/app/digest/page.tsx:5"]);
  assert.match(strict.reason, /web\/app\/digest\/page\.tsx:5 \(bash, per agreed reading k1\)/);
  // the cited branch changes: the reading is stale, and stops counting
  const f = join(root, "web/lib/commands.ts");
  writeFileSync(f, readFileSync(f, "utf8").replace('return { cmd: "bash", args };', 'return { cmd: "bash", args: ["-e", ...args] };'));
  m = model();
  assert.equal(box(m).commandClaims.find((k) => k.id === ships.claim.id).stale, true);
  assert.doesNotMatch(allows(m, ["tool-public", "tool-metered"]).reason, /per agreed reading k1/);
});

test("`brokers --unread` gives a skill what is left to read, with the readings so far", () => {
  const out = runBrokers(["--unread", root]).text;
  assert.match(out, /## @acme \(broker:@acme\)/);
  assert.match(out, /- helper web\/lib\/commands\.ts:buildCommand \(defined at web\/lib\/commands\.ts:6\), 1 site\(s\):/);
  assert.match(out, /returns `bash` when otherwise \(none of: RUN_PATH\) \[reads RELAY_RUN_PATH\] \(web\/lib\/commands\.ts:10\)/);
  assert.match(out, /reading k1 \[ratified, STALE\]: `bash` when RELAY_RUN_PATH unset, where the code runs/);
  assert.doesNotMatch(out, /names the code shows/, "--unread leaves out what is already read");
});
