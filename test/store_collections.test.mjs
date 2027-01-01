// THE DATA MAP'S CONVENTIONS, PROPOSED AS STORES (2026-10-30, a field review's
// §8.3): each collection is proposed with its name, key, schema, fields and
// the fields that name other records; a single file holding a tree or a lookup
// is a `vocabulary` store. A person agrees or rejects each (the store table's
// own decision), and a ratified collection routes a prompt that names it or
// one of its fields. Pinned against test/fixtures/data/code_demo and
// test/fixtures/data/vocab_demo.
//
//   npm run test:store-collections
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { decideStore, loadStores, proposeStores, saveStores, withProposal } from "../src/server/store_table.ts";
import { vocabularyRoute } from "../scripts/cli/vocab_route.mjs";

const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const fixture = (name) => join(HERE, "test/fixtures/data", name);

test("a collection is proposed with its conventions; a record folder already proposed takes them", () => {
  const root = fixture("code_demo");
  const env = buildPolyglotEnvelope(root).envelope;
  const byGlob = Object.fromEntries(proposeStores(root, env.files).map((e) => [e.glob, e]));
  const jobs = byGlob["data/jobs/*"];
  assert.ok(jobs, Object.keys(byGlob).join(", "));
  assert.equal(jobs.kind, "records");
  assert.deepEqual({ name: jobs.collection.name, key: jobs.collection.key, schema: jobs.collection.schema, references: jobs.collection.references },
    { name: "jobs", key: "slug", schema: "schemas/job.schema.json", references: [{ field: "employer.ref", to: "data/orgs/*" }] });
  assert.ok(jobs.collection.fields.includes("status"));
  assert.deepEqual(jobs.writers, ["app/records.py"]);
  assert.match(jobs.evidence[0], /^data map: 4 record\(s\) named "jobs", key slug, schema schemas\/job\.schema\.json \(by validator\); employer\.ref → data\/orgs\/\*/);
});

test("a tree or a lookup in a single file is a vocabulary store", () => {
  const root = fixture("vocab_demo");
  const env = buildPolyglotEnvelope(root).envelope;
  const vocab = proposeStores(root, env.files).filter((e) => e.kind === "vocabulary");
  assert.deepEqual(vocab.map((e) => [e.glob, e.vocabulary.map((v) => v.kind)]), [
    ["data/_areas.json", ["tree", "lookup", "lookup", "labels"]],
    ["data/_crafts.json", ["tree"]],
  ]);
});

test("ratified, a collection routes a prompt that names only one of its fields", () => {
  const src = fixture("code_demo");
  const root = mkdtempSync(join(tmpdir(), "vg-store-collections-"));
  try {
    cpSync(src, root, { recursive: true });
    const env = buildPolyglotEnvelope(root).envelope;
    saveStores(root, withProposal(loadStores(root), proposeStores(root, env.files)));
    // proposed only: routing reads ratified entries
    const routable = env.threads;
    const docOf = () => "";
    assert.deepEqual(vocabularyRoute(root, env, "add an employer field check", routable, docOf).said, []);
    const r = decideStore(loadStores(root), "data/jobs/*", true, { who: "test", via: "terminal" });
    saveStores(root, r.table);
    const routed = vocabularyRoute(root, env, "change how the employer field is written", routable, docOf);
    assert.deepEqual(routed.said, ["the store data/jobs/*"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
