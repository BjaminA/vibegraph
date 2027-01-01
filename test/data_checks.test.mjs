// CHECKS OVER DATA (2026-10-30, a field review's §8 F): schema-conforms,
// refs-resolve, unique and field-writers, through the constraint grammar with
// the facts every `check` and hook builds (src/server/quality/facts.ts), so a
// rule stated with one of them is checked like any other. Offenders are files
// and JSON paths, never a record's values. Pinned against
// test/fixtures/data/checks_demo: job-2 shares job-1's `code`, job-3 names no
// org, job-4's status is outside the schema's enum, and app/admin.py writes a
// status the rule keeps to app/jobs.py.
//
//   npm run test:data-checks
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildQualityFacts } from "../src/server/quality/facts.ts";
import { checkConstraint, describeCheck, isConstraintCheck } from "../src/server/constraint_grammar.ts";
import { CHECK_MENU } from "../src/server/check_menu.ts";

const ROOT = join(dirname(dirname(fileURLToPath(import.meta.url))), "test/fixtures/data/checks_demo");
let facts;
before(() => {
  const env = buildPolyglotEnvelope(ROOT).envelope;
  facts = buildQualityFacts({ envelope: env, root: ROOT, commit: "test", stack: buildStackIndex(env, ROOT) });
});
const run = (check) => { assert.ok(isConstraintCheck(check), JSON.stringify(check)); return checkConstraint(facts, check); };

test("schema-conforms: the bound schema, applied by a standard validator; the error is a path, not a value", () => {
  const r = run({ rule: "schema-conforms", collection: "data/jobs/*" });
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, ["data/jobs/job-4.json: /status must be equal to one of the allowed values"]);
  assert.equal(run({ rule: "schema-conforms", collection: "data/orgs/*" }).verdict, "unverifiable", "no schema bound, none named");
});

test("schema-conforms through a relative `$ref` from a URL `$id` to a base schema with its own `$id`", () => {
  const r = run({ rule: "schema-conforms", collection: "data/towns/*" });
  assert.equal(r.verdict, "violated", r.reason);
  assert.deepEqual(r.offenders, ["data/towns/hull.json: (record) must have required property 'slug'"]);
});

test("refs-resolve: a value that names no record", () => {
  const r = run({ rule: "refs-resolve", collection: "data/jobs/*", field: "employer.ref", to: "data/orgs/*" });
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, ["data/jobs/job-3.json"]);
  assert.equal(run({ rule: "refs-resolve", collection: "jobs", field: "missing", to: "orgs" }).verdict, "unverifiable", "by name, and a field nothing has");
});

test("unique: files that share a value, never the value", () => {
  const r = run({ rule: "unique", collection: "data/jobs/*", field: "code" });
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, ["data/jobs/job-1.json, data/jobs/job-2.json share one"]);
  assert.doesNotMatch(JSON.stringify(r), /A1/);
  assert.equal(run({ rule: "unique", collection: "data/jobs/*", field: "slug" }).verdict, "pass");
});

test("field-writers: the code join's key paths decide who writes a field", () => {
  const r = run({ rule: "field-writers", collection: "data/jobs/*", field: "status", by: ["app/jobs.py"] });
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, ["force (app/admin.py:9)"]);
  assert.equal(run({ rule: "field-writers", collection: "data/jobs/*", field: "status", by: ["app/"] }).verdict, "pass");
});

test("the grammar knows the kinds: validated, described, on the draft menu; a bad shape is refused", () => {
  assert.equal(isConstraintCheck({ rule: "unique", collection: "data/jobs/*" }), false, "a field is required");
  assert.equal(describeCheck({ rule: "field-writers", collection: "data/jobs/*", field: "status", by: ["app/jobs.py"] }), "only app/jobs.py write `status` of `data/jobs/*`");
  for (const k of ["schema-conforms", "refs-resolve", "unique", "field-writers"]) assert.ok(CHECK_MENU.some((m) => m.rule === k), k);
});
