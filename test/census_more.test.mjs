// The census, wider (2026-10-30, src/server/census_more.ts; a field review's
// §3.7.6: the census found 0 rules on a project whose habits were plain).
// Three kinds, each offered with the check that passes on the code today and
// dropped when it does not: writes after a call (`precedes`), a folder's
// imports (`layer`, removed 2026-11-19), a folder's writers (`generated-by`). Built on a small
// Python project made here, so each case is visible in the test.
//
//   npm run test:census-more
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { moreCandidates } from "../src/server/census_more.ts";
import { census } from "../src/server/project_direction.ts";

function project(t, extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "vg-census-more-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (rel, text) => { mkdirSync(join(root, rel, ".."), { recursive: true }); writeFileSync(join(root, rel), text); };
  put("lib/store.py", [
    "from pathlib import Path", "", "",
    "def archive(name):", "    Path(\"archive/\" + name).write_text(\"\")", "", "",
    "def save_team(text):", "    archive(\"team\")", "    Path(\"data/team.json\").write_text(text)", "", "",
    "def save_role(text):", "    archive(\"role\")", "    Path(\"data/role.json\").write_text(text)", "",
  ].join("\n"));
  put("build.py", [
    "from pathlib import Path", "", "",
    "def main():", "    Path(\"dist/a.json\").write_text(\"{}\")", "    Path(\"dist/b.json\").write_text(\"{}\")", "",
  ].join("\n"));
  for (const n of ["fetch", "parse", "report"]) put(`tools/${n}.py`, `import json\n\n\ndef ${n}(x):\n    return json.dumps(x)\n`);
  for (const [rel, text] of Object.entries(extra)) put(rel, text);
  return root;
}
const files = (root) => buildPolyglotEnvelope(root, { skipSystem: true }).envelope.files;
const byBasis = (cs) => Object.fromEntries(cs.map((c) => [c.basis, c]));

test("each kind is proposed with the check that passes today", (t) => {
  const by = byBasis(moreCandidates(files(project(t))));
  assert.deepEqual(by["precedes:data/**"]?.check, { rule: "precedes", before: "archive", writes: "data/**", allowTests: true });
  assert.match(by["precedes:data/**"].text, /^Every write under data\/ comes after a call to archive$/);
  assert.deepEqual(by["writers:dist/**"]?.check, { rule: "generated-by", outputs: "dist/**", by: ["build.py"] });
});

// 2026-11-19: the census no longer proposes `layer` rules. Both forms carried
// today's imports as the allowed list: a snapshot, not a rule (bench h016 test 2:
// 0 caught, 2 drifted, 4 lost of 8 over a year of two applications).
test("no layer rule is proposed: today's imports are a snapshot, not a rule", (t) => {
  const cs = moreCandidates(files(project(t)));
  assert.deepEqual(cs.filter((c) => c.basis.startsWith("layer:") || c.check?.rule === "layer").map((c) => c.basis), []);
});

test("a candidate whose own check would fail is not offered", (t) => {
  // a write under data/ with no archive() before it: "archive before edit" is not what the code does
  const root = project(t, { "lib/quick.py": "from pathlib import Path\n\n\ndef quick(text):\n    Path(\"data/quick.json\").write_text(text)\n" });
  const by = byBasis(moreCandidates(files(root)));
  assert.equal(by["precedes:data/**"], undefined);
});

test("a check a stated rule already carries is that rule's, not a second proposal", (t) => {
  const f = files(project(t));
  const stated = [{ check: { rule: "precedes", before: "archive", writes: "data/**", allowTests: true } }];
  const found = census({ stack: { tools: [] }, model: { nodes: [], edges: [] }, files: f, plan: null, stated });
  assert.ok(!found.some((c) => c.basis === "precedes:data/**"));
  assert.ok(found.some((c) => c.basis === "writers:dist/**"), "the others still come");
});
