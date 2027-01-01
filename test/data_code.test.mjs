// THE CODE AND THE DATA, JOINED (2026-10-30, a field review's §8 D, with the
// two parts of §8 B that need the code). The parser records key paths on names
// (scripts/key_paths.py, scripts/frontends/jsts/key_paths.mjs); the data map,
// given the parsed files, places each file read and write on a collection or a
// registry (src/server/code_paths.ts), says which functions read and write
// each field, draws lineage per thread, binds a schema a validator call names,
// and matches models declared in code by key overlap.
// Pinned against test/fixtures/data/code_demo.
//
//   npm run test:data-code
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildDataMap, formatDataMap } from "../src/server/data_map.ts";
import { matchesGlob } from "../src/server/code_paths.ts";

const ROOT = join(dirname(dirname(fileURLToPath(import.meta.url))), "test/fixtures/data/code_demo");
let env, m;
before(() => {
  env = buildPolyglotEnvelope(ROOT).envelope;
  m = buildDataMap(ROOT, { files: env.files, threads: env.threads });
});
const uses = (target, op) => m.code.uses.filter((u) => u.target === target && u.op === op).map((u) => u.fn).sort();
const fields = (target, op) => [...new Set(m.code.fields.filter((f) => f.target === target && f.op === op).map((f) => `${f.path}@${f.fn}`))].sort();

test("the parser: key paths on names, read and written, in both languages", () => {
  const py = env.files["app/records.py"].keyAccess.filter((k) => k.line >= 26 && k.line <= 35).map((k) => [k.name, k.path, k.op]);
  assert.deepEqual(py, [["rec", "employer.ref", "read"], ["rec", "status", "write"]]);
  assert.deepEqual(env.files["web/org.ts"].keyAccess.map((k) => [k.name, k.path, k.op]), [["rec", "name", "read"], ["rec", "town", "read"]]);
});

test("uses: every read and write placed, through a glob loop over a literal tuple and a parenthesised path", () => {
  assert.deepEqual(uses("data/jobs/*", "read"), ["check_all", "close_job", "load_all"]);
  assert.deepEqual(uses("data/jobs/*", "write"), ["close_job"]);
  assert.deepEqual(uses("data/orgs/*", "read"), ["check_all", "load_all", "orgTown"], "`for kind in KINDS` is jobs and orgs; the TS template too");
  assert.deepEqual(uses("reports/*", "write"), ["build_reports"]);
  assert.equal(m.code.unplaced, 1, "the validator's own `schema_path.read_text()`: a parameter, not placed");
});

test("a path that could be any of several is placed on none; a validator naming two records binds none", () => {
  assert.equal(m.code.possible, 1, "save_any's `data/{kind}/…` with kind a parameter: jobs or orgs");
  assert.equal(m.code.uses.some((u) => u.fn === "save_any"), false);
  assert.equal(m.code.ambiguousValidators, 1, "check_all validates jobs and orgs against one schema");
  assert.deepEqual(m.code.validators.map((v) => [v.target, v.schema]).sort(), [["data/_tags.json", "schemas/tags.json"], ["data/jobs/*", "schemas/job.schema.json"]]);
});

test("fields: read and written per function; a key set on what the function writes", () => {
  assert.deepEqual(fields("data/jobs/*", "read"), ["employer.ref@close_job", "slug@load_all"]);
  assert.deepEqual(fields("data/jobs/*", "write"), ["status@close_job"]);
  assert.deepEqual(fields("data/orgs/*", "read"), ["name@orgTown", "slug@load_all", "town@orgTown"]);
  assert.deepEqual(fields("reports/*", "write"), ["open@build_reports"]);
  assert.deepEqual(fields("data/_tags.json", "read"), ["tags@names"], "`self.doc` bound in __init__, read in another method");
});

test("lineage: a thread that reads two collections and writes a third", () => {
  assert.deepEqual(m.code.lineage.map((e) => [e.from, e.to, e.threads.includes("app/cli.py:main")]), [["data/jobs/*", "reports/*", true], ["data/orgs/*", "reports/*", true]]);
});

test("schemas a validator call names: a collection, and a single file that becomes a registry", () => {
  const jobs = m.collections.find((c) => c.glob === "data/jobs/*");
  assert.deepEqual({ file: jobs.schema.file, by: jobs.schema.by, at: jobs.schema.at }, { file: "schemas/job.schema.json", by: "validator", at: "app/records.py:30" });
  assert.deepEqual(m.registries.map((r) => [r.file, r.schema.file, r.schema.by]), [["data/_tags.json", "schemas/tags.json", "validator"]]);
  assert.equal(m.collections.find((c) => c.glob === "data/orgs/*").schema, undefined);
});

test("shapes declared in code match by key overlap, never bind", () => {
  assert.deepEqual(m.collections.find((c) => c.glob === "data/orgs/*").shapes.map((s) => [s.name, s.kind, s.file]), [["Org", "pydantic", "app/records.py"]]);
});

test("a pattern needs a literal it shares with the glob; the run-time head is the root", () => {
  assert.equal(matchesGlob(["{root}", "data", "jobs", "{slug}.json"], "data/jobs/*"), true);
  assert.equal(matchesGlob(["{dir}", "{name}.json"], "reports/*"), false, "nothing literal: no evidence");
  assert.equal(matchesGlob(["data", "jobs", "x.json"], "data/orgs/*"), false);
  assert.equal(matchesGlob(["cache", "data", "jobs", "x.json"], "data/jobs/*"), false, "a literal head is not the root");
});

test("the page and its limits; --no-code says the code was not read", () => {
  const md = formatDataMap(m);
  for (const line of [/written by: close_job/, /- field `status`: written in close_job/, /## Lineage/, /by a validator call at `app\/records\.py:30`/, /9 read\(s\) and write\(s\) placed on a collection or registry; 1 could be any of several/, /1 validator call\(s\) name several schemas or records and bind none/]) assert.match(md, line);
  assert.match(formatDataMap(buildDataMap(ROOT)), /the code was not read/);
});
