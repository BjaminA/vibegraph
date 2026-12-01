// THE DATA MAP, WIDER (2026-10-30, a field review's §8 A to C, the parts the
// first cut left): a folder of unlike files split by key overlap, CSV rows,
// Markdown front matter, a schema found by its content and bound by `$id`, the
// `$ref` graph, registries, declared shapes (an unbound JSON Schema, OpenAPI's
// components) matched by key overlap and never by name, a field's name used
// only to break a tie, and references that are paths inside the repository.
// Pinned against test/fixtures/data/shapes_demo.
//
//   npm run test:data-shapes
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDataMap, formatDataMap } from "../src/server/data_map.ts";

const ROOT = join(dirname(dirname(fileURLToPath(import.meta.url))), "test/fixtures/data/shapes_demo");
let m;
before(() => { m = buildDataMap(ROOT); });
const col = (glob) => m.collections.find((c) => c.glob === glob);
const ref = (from, field) => m.references.filter((r) => r.from === from && r.field === field);

test("inventory: a folder of unlike files splits by key overlap; CSV rows and front matter are records", () => {
  assert.deepEqual(m.collections.map((c) => c.glob), [
    "catalog/* (records with sku)", "catalog/* (records with vendor_id)", "people/*", "posts/*", "projects/*", "sales.csv", "squads/*", "teams/*",
  ]);
  assert.deepEqual([col("catalog/* (records with sku)").records, col("catalog/* (records with vendor_id)").records], [4, 3]);
  const sales = col("sales.csv");
  assert.deepEqual({ format: sales.format, records: sales.records, keys: sales.fields.map((f) => f.key) }, { format: "csv", records: 5, keys: ["region", "sku", "units"] });
  const posts = col("posts/*");
  assert.equal(posts.format, "front-matter");
  assert.equal(posts.records, 4, "index.md has no front matter: not a record");
  assert.ok(!m.collections.some((c) => c.glob.startsWith("schemas") || c.glob.startsWith("api")), "a schema or an OpenAPI document is not a record");
});

test("schema: a schema found by its content binds by `$id`; its `$ref`s are the graph", () => {
  assert.deepEqual({ file: col("people/*").schema.file, by: col("people/*").schema.by, refs: col("people/*").schema.refs }, { file: "schemas/person.json", by: "$id", refs: ["schemas/address.json"] });
  assert.deepEqual(m.schemaRefs, [{ from: "schemas/person.json", to: "schemas/address.json" }]);
});

test("registries: a single file bound to its own schema is listed, not a collection", () => {
  assert.deepEqual(m.registries.map((r) => [r.file, r.keys, r.schema.file, r.schema.by]), [["settings/_flags.json", ["beta", "dark_mode"], "settings/_flags.schema.json", "$schema"]]);
});

test("declared shapes: matched by key overlap, never bound; an unmatched one is listed", () => {
  assert.deepEqual(col("catalog/* (records with sku)").shapes.map((s) => [s.name, s.kind, s.file]), [["Product", "openapi", "api/openapi.yaml"]]);
  assert.deepEqual(col("catalog/* (records with vendor_id)").shapes.map((s) => [s.name, s.kind]), [["vendor", "json-schema"]]);
  assert.equal(col("catalog/* (records with vendor_id)").schema, undefined, "an overlap is not a binding");
  assert.deepEqual(m.shapes.map((s) => [s.name, s.kind]), [["address", "json-schema"]]);
});

test("references: CSV and front matter link like any record; a name breaks a tie only; paths resolve to files", () => {
  assert.equal(ref("sales.csv", "sku")[0]?.to, "catalog/* (records with sku)");
  assert.equal(ref("posts/*", "author")[0]?.to, "people/*");
  const team = ref("projects/*", "team_id");
  assert.deepEqual(team.map((r) => [r.to, r.tieBrokenBy]), [["teams/*", "name"]], "alpha/beta/gamma name both teams and squads");
  assert.deepEqual(ref("projects/*", "brief").map((r) => [r.to, r.how, r.coverage]), [["(files)", "paths", 1]]);
  assert.equal(ref("projects/*", "status").length, 0);
});

test("the page says each of them", () => {
  const md = formatDataMap(m);
  for (const line of [/## sales\.csv \(1 file\(s\), CSV rows\)/, /schema: schemas\/person\.json \(by \$id\); refers to schemas\/address\.json/, /## Registries/, /declared shapes with these keys \(an overlap, not a binding\): Product \(openapi/, /the field's name chose this one/, /## Declared shapes no collection matches/, /schemas\/person\.json → schemas\/address\.json/]) assert.match(md, line);
  assert.doesNotMatch(md, /Product number|Vendor v-|A post about|The body is never read/, "no record's text");
});
