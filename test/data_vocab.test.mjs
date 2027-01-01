// VOCABULARIES (2026-10-30, a field review's §8 E): trees, parent hierarchies,
// lookups and label maps found by the data's shape, with the code that
// consumes each (the class that holds the document and its public methods).
// Counts and key names only, never an id or a label. Pinned against
// test/fixtures/data/vocab_demo.
//
//   npm run test:data-vocab
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildDataMap, formatDataMap } from "../src/server/data_map.ts";
import { vocabTree } from "../src/server/data_vocab_tree.ts";

const ROOT = join(dirname(dirname(fileURLToPath(import.meta.url))), "test/fixtures/data/vocab_demo");
let m;
before(() => {
  const env = buildPolyglotEnvelope(ROOT).envelope;
  m = buildDataMap(ROOT, { files: env.files, threads: env.threads });
});
const v = (source, at) => m.vocabularies.find((x) => x.source === source && x.at === at);

test("a tree: nodes through every child key, depth, alias fields", () => {
  const tree = v("data/_areas.json", "tree");
  assert.deepEqual({ kind: tree.kind, nodes: tree.nodes, depth: tree.depth, childKeys: tree.childKeys, aliases: tree.aliases }, { kind: "tree", nodes: 6, depth: 3, childKeys: ["children"], aliases: ["aliases"] });
  const crafts = v("data/_crafts.json", "families");
  assert.deepEqual({ nodes: crafts.nodes, depth: crafts.depth, childKeys: crafts.childKeys }, { nodes: 7, depth: 2, childKeys: ["crafts"] }, "children under another key name");
});

test("lookups onto the tree, a label map, a parent hierarchy; a small config object is none of them", () => {
  for (const at of ["projections/courses.subject", "projections/shops.kind"]) assert.deepEqual([v("data/_areas.json", at).kind, v("data/_areas.json", at).onto], ["lookup", "tree"]);
  assert.deepEqual([v("data/_areas.json", "levels").kind, v("data/_areas.json", "levels").nodes], ["labels", 5]);
  assert.deepEqual([v("data/places/*", "").kind, v("data/places/*", "").nodes, v("data/places/*", "").depth], ["parent", 6, 4]);
  assert.equal(m.vocabularies.some((x) => x.source === "data/_settings.json"), false);
});

test("consumers: the class holding the document with its public methods; a function that reads one", () => {
  assert.deepEqual(v("data/_areas.json", "tree").consumers, [{ file: "app/areas.py", cls: "Areas", methods: ["project", "resolve"] }]);
  assert.deepEqual(v("data/_crafts.json", "families").consumers, [{ file: "app/areas.py", fn: "crafts" }]);
});

test("privacy: no id or label reaches the page", () => {
  const md = formatDataMap(m);
  assert.match(md, /## Vocabularies/);
  for (const word of ["woodwork", "Woodwork", "joinery", "carpentry", "Expert", "lace", "kitchen"]) assert.doesNotMatch(md, new RegExp(`\\b${word}\\b`), word);
});

// ── the tree a person opens in the Data lens (data_vocab_tree.ts) ─────
const strip = (ns) => ns.map((n) => [n.id, ...(n.children ? [strip(n.children)] : [])]);

test("a tree, by its child keys, with labels", () => {
  const t = vocabTree(ROOT, "data/_areas.json", "tree");
  assert.deepEqual(strip(t.nodes), [["build", [["wood"], ["metal", [["steel"]]]]], ["grow", [["veg"]]]]);
  assert.equal(t.nodes[0].label, "Building things");
  assert.deepEqual([t.shown, t.total], [6, 6]);
  assert.deepEqual(strip(vocabTree(ROOT, "data/_crafts.json", "families").nodes), [["fine", [["lace"], ["jewellery"]]], ["heavy", [["masonry"], ["smithing"], ["roofing"]]]]);
});

test("a parent hierarchy from a collection's records; a lookup as its entries", () => {
  assert.deepEqual(strip(vocabTree(ROOT, "data/places/*", "").nodes), [["all", [["home", [["garden", [["shed"]]], ["kitchen"]]], ["work"]]]]);
  assert.deepEqual(vocabTree(ROOT, "data/_areas.json", "projections/courses.subject").nodes, [{ id: "carpentry", label: "wood" }, { id: "forge", label: "metal" }, { id: "allotment", label: "veg" }]);
});

test("only what the data map found is read: another file or path is no vocabulary", () => {
  assert.equal(vocabTree(ROOT, "data/_settings.json", "site"), null, "a config object");
  assert.equal(vocabTree(ROOT, "../../package.json", ""), null, "outside the map");
});
