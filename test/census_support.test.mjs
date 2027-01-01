// The census proposes only what the code supports (2026-11-03, M-DECLARED.6;
// src/server/census_more.ts). A field review on a research platform: "every
// write under out/x/ comes after a call to load_index" held in a few places
// by incidental call order, and a rule was offered about `?.all`, a call whose
// receiver nothing resolves. Built on a small Python project made here.
//
//   npm run test:census-support
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { moreCandidates } from "../src/server/census_more.ts";

function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), "vg-census-support-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [rel, lines] of Object.entries(files)) {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), lines.join("\n") + "\n");
  }
  return buildPolyglotEnvelope(root, { skipSystem: true }).envelope.files;
}
const precedes = (files) => moreCandidates(files).filter((c) => c.check.rule === "precedes");
const HELPERS = ["def stamp():", "    return 1", "", "", "def render(text):", "    return text.upper()", "", ""];

test("a precedes rule needs the earlier call to feed the write, not only to come before it", (t) => {
  const order = project(t, { "lib/out.py": ["from pathlib import Path", "", "", ...HELPERS,
    "def save_a(text):", "    stamp()", "    Path(\"out/a.json\").write_text(text)", "", "",
    "def save_b(text):", "    stamp()", "    Path(\"out/b.json\").write_text(text)"] });
  assert.deepEqual(precedes(order), [], "stamp() runs first in both, and nothing it returns reaches the write");
  const fed = project(t, { "lib/out.py": ["from pathlib import Path", "", "", ...HELPERS,
    "def save_a(text):", "    stamp()", "    body = render(text)", "    Path(\"out/a.json\").write_text(body)", "", "",
    "def save_b(text):", "    stamp()", "    body = render(text)", "    Path(\"out/b.json\").write_text(body)"] });
  assert.deepEqual(precedes(fed).map((c) => c.check.before), ["render"], "render() makes what is written; stamp() still does not count");
});

test("a call whose receiver nothing resolves is never a rule's subject", (t) => {
  const files = project(t, { "lib/out.py": ["from pathlib import Path", "", "",
    "def all_rows():", "    return []", "", "",
    "def save_a(xs):", "    rows = xs[0].all_rows()", "    Path(\"out/a.json\").write_text(str(rows))", "", "",
    "def save_b(xs):", "    rows = xs[0].all_rows()", "    Path(\"out/b.json\").write_text(str(rows))"] });
  // `xs[0].all_rows()` is spelled `?.all_rows`: which all_rows runs is not known
  assert.deepEqual(precedes(files), []);
});
