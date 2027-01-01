// The rule harvest reads the project, not its copies (2026-10-30,
// src/server/harvest_copies.ts, a field review's §3.9): .vibegraphignore is
// honoured, a folder of old copies is narrative, and one sentence in several
// files is one candidate with `alsoIn`.
//
//   npm run test:harvest-copies
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { harvestRules, formatHarvest } from "../src/server/rule_harvest.ts";

let tmp;
const put = (rel, text) => { mkdirSync(dirname(join(tmp, rel)), { recursive: true }); writeFileSync(join(tmp, rel), text); };
const RULE = "Only `ledger.append_entry` may write the ledger file, because every other writer has corrupted it.";
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-harvest-"));
  put("ledger.py", "def append_entry(path, text):\n    with open(path, \"a\") as f:\n        f.write(text)\n");
  put("tool.py", "from ledger import append_entry\n\n\ndef main():\n    append_entry(\"log.txt\", \"x\")\n");
  put("CLAUDE.md", `# Rules\n\n${RULE}\n`);
  put("docs/notes.md", `# Notes\n\n${RULE.replace("Only", "only").replace(", because", " -- because").replace(/\.$/, "!")}\n`);
  put("_archive/CLAUDE-V1.md", `# Rules\n\n${RULE}\n`);
  put("drafts/CLAUDE.md", `# Rules\n\n${RULE}\n`);
  put(".vibegraphignore", "drafts/\n");
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("one sentence in several files is one candidate; ignored files and old copies are not read", () => {
  const env = buildPolyglotEnvelope(tmp).envelope;
  const r = harvestRules(tmp, env, buildStackIndex(env, tmp));
  const hits = r.candidates.filter((c) => /ledger/i.test(c.quote) && /corrupted/i.test(c.quote));
  assert.equal(hits.length, 1, hits.map((c) => c.file).join(", "));
  assert.equal(hits[0].file, "CLAUDE.md", "the rule section wins (tier 1)");
  assert.deepEqual(hits[0].alsoIn, ["docs/notes.md:3"], "other case, dashes and a full stop: the same sentence; _archive/ and the ignored drafts/ are not read");
  assert.match(formatHarvest(r), /also in docs\/notes\.md/);
});
