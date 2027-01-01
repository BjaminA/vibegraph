// The data, mapped (2026-10-30, src/server/data_map.ts, from a field review's
// §8: a repository whose architecture is mostly its records read as
// "documents, not code"). Layers A to C: collections by folder, a schema bound
// with its drift, and the references between collections. Fixture
// test/fixtures/data/records_demo (its README says what each file is for).
//
//   npm run test:data-map
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildDataMap, formatDataMap } from "../src/server/data_map.ts";
import { runDataMap } from "../scripts/cli/data_map.mjs";

const ROOT = "test/fixtures/data/records_demo";
const col = (m, glob) => m.collections.find((c) => c.glob === glob);
const field = (c, key) => c.fields.find((f) => f.key === key);

test("collections by folder: a lone config file is not one, a JSONL file is", () => {
  const m = buildDataMap(ROOT);
  assert.deepEqual(m.collections.map((c) => c.glob), ["logs/*", "records/events/*", "records/feed.yaml", "records/jobs/*", "records/orgs/*", "records/people/*/links.json", "records/people/*/notes.json", "records/people/*/profile.json", "records/plans/*", "records/roles.json", "records/services/*"]);
  assert.ok(!m.collections.some((c) => c.glob.includes("schema")), "a schema folder is not records");
  const orgs = col(m, "records/orgs/*");
  assert.equal(orgs.files, 6);
  assert.equal(orgs.record, "file");
  assert.equal(field(orgs, "$schema"), undefined, "the binding is reported under the schema, not as a field");
});

test("one folder per record: a collection per recurring file name, keyed by the folder", () => {
  const m = buildDataMap(ROOT);
  const profile = col(m, "records/people/*/profile.json");
  assert.equal(profile.record, "folder");
  assert.equal(profile.name, "profile");
  assert.equal(profile.files, 4);
  assert.equal(field(profile, "handle").stem, true, "the handle equals the record's folder name");
  assert.ok(!m.collections.some((c) => /extra|people\/\*\/\*$/.test(c.glob)), "a file in one folder only is not a collection");
  assert.equal(m.references.find((r) => r.from === "records/people/*/profile.json")?.to, "records/orgs/*");
  assert.match(formatDataMap(m), /## records\/people\/\*\/profile\.json \(4 file\(s\), one folder per record\)/);
});

test("an array of records is a file of many: its own collection beside single records, or one per folder", () => {
  const m = buildDataMap(ROOT);
  const roles = col(m, "records/roles.json");
  assert.deepEqual({ files: roles.files, records: roles.records, name: roles.name }, { files: 1, records: 3, name: "roles" });
  assert.deepEqual(field(roles, "role").enum, undefined, "three records are too few to call a field an enum");
  const links = col(m, "records/people/*/links.json");
  assert.deepEqual({ files: links.files, records: links.records }, { files: 4, records: 8 });
  assert.equal(m.references.find((r) => r.from === "records/people/*/links.json")?.to, "records/orgs/*");
});

test("YAML and TOML records: a modeline binds a schema, a stream is a file of many, a TOML date is a date; a manifest is not a record", () => {
  const m = buildDataMap(ROOT);
  const events = col(m, "records/events/*");
  assert.equal(events.records, 3);
  assert.deepEqual({ file: events.schema?.file, by: events.schema?.by }, { file: "records/schema/event.schema.json", by: "$schema" }, "the yaml-language-server modeline");
  assert.deepEqual(events.schema.outsideEnum, [{ key: "level", values: ["debug"] }]);
  assert.deepEqual({ files: col(m, "records/feed.yaml").files, records: col(m, "records/feed.yaml").records }, { files: 1, records: 3 });
  const plans = col(m, "records/plans/*");
  assert.equal(field(plans, "start").date, true, "TOML's local date reads as a date");
  for (const from of ["records/events/*", "records/plans/*"]) {
    assert.equal(m.references.find((r) => r.from === from)?.to, "records/orgs/*", from);
  }
  assert.ok(!m.collections.some((c) => c.glob.startsWith("deploy/")), "Kubernetes manifests are deployment");
});

test("single registries with their own schemas are not a collection; build output is left out, said", () => {
  const m = buildDataMap(ROOT);
  assert.ok(!m.collections.some((c) => c.glob.startsWith("records/*")), "two files naming two schemas are two singletons");
  assert.ok(!m.collections.some((c) => c.glob.startsWith("out/")));
  assert.ok(m.limits.some((l) => /build output beside a manifest left out: out/.test(l)), m.limits.join(" | "));
});

test("fields: an enum only for repeated short strings, a key only for word-like unique values", () => {
  const m = buildDataMap(ROOT);
  const orgs = col(m, "records/orgs/*"), services = col(m, "records/services/*");
  assert.deepEqual(field(orgs, "kind").enum, ["charity", "company", "university"]);
  assert.equal(field(orgs, "name").enum, undefined, "unique text is not an enum");
  assert.equal(field(orgs, "name").id, undefined, "a unique sentence is text, not a key");
  assert.equal(field(orgs, "slug").id, true);
  assert.equal(field(orgs, "slug").stem, true, "slug equals the file's name");
  assert.equal(field(services, "provider").id, true, "unique, and still a link");
  assert.deepEqual(field(col(m, "records/jobs/*"), "employer.type").enum, ["orgs"], "one nested level is read");
  const posted = field(col(m, "records/jobs/*"), "posted");
  assert.deepEqual({ date: posted.date, enum: posted.enum }, { date: true, enum: undefined }, "repeated dates are a date, not a vocabulary");
});

test("record folders named like another collection's records: one link for the folder family", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-data-map-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  cpSync(ROOT, tmp, { recursive: true });
  for (const o of ["acme", "globex", "initech"]) {
    mkdirSync(join(tmp, "records/detail", o), { recursive: true });
    for (const f of ["meta.json", "size.json"]) writeFileSync(join(tmp, "records/detail", o, f), JSON.stringify({ seen: 1, source: "x" }));
  }
  const fam = buildDataMap(tmp).references.filter((r) => r.from === "records/detail/*/");
  assert.deepEqual(fam.map((r) => [r.field, r.to, r.how]), [["(folder name)", "records/orgs/*", "stems"]]);
});

test("schema: bound by $schema, with drift both ways", () => {
  const s = col(buildDataMap(ROOT), "records/orgs/*").schema;
  assert.equal(s.file, "records/schema/org.schema.json");
  assert.equal(s.by, "$schema");
  assert.deepEqual(s.missingRequired, [{ key: "founded", files: 6 }]);
  assert.deepEqual(s.outsideEnum, [{ key: "kind", values: ["university"] }]);
  assert.deepEqual(s.undeclared, []);
});

test("a schema beside the records binds when no record names one; an undeclared field is said", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-data-map-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  cpSync(ROOT, tmp, { recursive: true });
  writeFileSync(join(tmp, "records/services/service.schema.json"), JSON.stringify({ properties: { slug: {}, title: {} }, required: ["slug"] }));
  const s = col(buildDataMap(tmp), "records/services/*").schema;
  assert.equal(s.by, "beside");
  assert.deepEqual(s.undeclared, ["provider"]);
  assert.deepEqual(s.missingRequired, []);
});

test("references: by file name, typed, reciprocal, with the dangling count", () => {
  const refs = buildDataMap(ROOT).references;
  const by = (from, f) => refs.filter((r) => r.from === from && r.field === f);
  const services = by("records/orgs/*", "services");
  assert.equal(services.length, 1);
  // each org lists its own service and one another org provides: 6 of 12 links agree both ways
  assert.deepEqual({ ...services[0], coverage: undefined }, { from: "records/orgs/*", field: "services", to: "records/services/*", how: "stems", many: true, coverage: undefined, dangling: 1, reciprocal: "records/services/* provider", agree: 0.5 });
  assert.equal(by("records/services/*", "provider")[0].to, "records/orgs/*", "a one-to-one link is not taken for a key");
  const employer = by("records/jobs/*", "employer");
  assert.equal(employer.length, 1);
  assert.equal(employer[0].how, "typed");
  assert.equal(employer[0].to, "records/orgs/*");
  assert.equal(by("records/jobs/*", "employer.ref").length, 0, "a typed link's own parts are not a second link");
  assert.equal(refs.length, 7, JSON.stringify(refs));
});

test("privacy: no record's text reaches the map, the Markdown or the CLI's JSON", () => {
  const m = buildDataMap(ROOT);
  for (const out of [JSON.stringify(m), formatDataMap(m), runDataMap([ROOT, "--json"]).text, runDataMap([ROOT]).text]) {
    assert.ok(!/private text/.test(out), "a name or title value leaked");
    assert.ok(!/acme|globex|svc-/.test(out), "an id value leaked");
    assert.ok(!/people\/ann|"ann"|\bbo\b/.test(out), "a record's folder name leaked");
  }
});

test("the export writes data-map.md when collections exist", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-data-map-export-"));
  const cache = mkdtempSync(join(tmpdir(), "vg-data-map-cache-"));
  t.after(() => { rmSync(tmp, { recursive: true, force: true }); rmSync(cache, { recursive: true, force: true }); });
  cpSync(ROOT, tmp, { recursive: true });
  writeFileSync(join(tmp, "app.py"), "import json\n\n\ndef load(p):\n    with open(p) as f:\n        return json.load(f)\n");
  process.env.VG_CACHE_DIR = cache;
  const { exportKnowledge } = await import("../scripts/export_knowledge.mjs");
  const out = join(tmp, "knowledge");
  exportKnowledge({ root: tmp, out, commit: "test" });
  const md = join(out, "data-map.md");
  assert.ok(existsSync(md), "data-map.md written");
  assert.match(readFileSync(md, "utf-8"), /records\/orgs\/\* `services` → records\/services\/\*/);
});
