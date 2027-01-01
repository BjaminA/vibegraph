// Evidence before tokens (2026-11-03, M-DECLARED.2). A field review on a
// Python research platform: `architecture --propose` and `brief codebase` each
// spent a model call on a prompt with 0 trusted documents, 0 data zones and 2
// deployment facts. A token-spending step now counts what it will be given and
// stops when all three are that thin, naming the zero-token step that supplies
// each; `--anyway` is a person's call. And a person can trust every committed
// document in one step (`sources trust --tracked`).
//
//   npm run test:evidence-gate
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evidenceShort, evidenceOf } from "../src/server/evidence_check.ts";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { trackedToTrust } from "../scripts/cli/sources.mjs";
import { decideDocTrust, trustedDocFiles } from "../src/server/doc_trust.ts";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CLI = join(ROOT, "scripts/cli/main.mjs");
const THIN_PROJECT = join(ROOT, "test/fixtures/declared/roots_demo");

test("the bar: no trusted document, no data zone and under 3 deployment facts stops; any one of them enough goes ahead", () => {
  const stop = evidenceShort({ documents: 0, zones: 0, deployment: 2 });
  assert.ok(stop);
  assert.match(stop[0], /0 trusted document\(s\), 0 data zone\(s\), 2 deployment fact\(s\)/);
  assert.ok(stop.some((l) => l.includes("sources trust --tracked")), "it names the step that supplies documents");
  assert.equal(evidenceShort({ documents: 0, zones: 0, deployment: 3 }), null);
  assert.equal(evidenceShort({ documents: 1, zones: 0, deployment: 0 }), null);
  assert.equal(evidenceShort({ documents: 0, zones: 2, deployment: 0 }), null);
});

test("architecture --propose and brief codebase stop on a thin project before any model is asked", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-evidence-"));
  try {
    const proj = join(tmp, "proj");
    cpSync(THIN_PROJECT, proj, { recursive: true });
    // a stand-in for claude that leaves a mark if it is ever run
    const mark = join(tmp, "asked");
    const stub = join(tmp, "stub.mjs");
    writeFileSync(stub, `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(mark)}, "asked"); process.stdout.write(JSON.stringify({ result: "{}" }));\n`);
    const env = { ...process.env, VG_CLAUDE_BIN: `${process.execPath} ${stub}`, VG_CACHE_DIR: join(tmp, "cache") };
    const arch = spawnSync(process.execPath, [CLI, "architecture", proj, "--propose"], { env, encoding: "utf-8" });
    assert.equal(arch.status, 4, arch.stderr);
    assert.match(arch.stdout + arch.stderr, /Stopped before spending tokens: the model would draft from almost nothing/);
    const brief = spawnSync(process.execPath, [CLI, "brief", "codebase", proj], { env, encoding: "utf-8" });
    assert.equal(brief.status, 4, brief.stderr);
    assert.equal(existsSync(mark), false, "no model was asked");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("drafting on thin evidence anyway is the person's step", () => {
  assert.equal(personOnlyStep("architecture", ["--propose", "--anyway"]), "architecture --anyway");
  assert.equal(personOnlyStep("brief", ["codebase", "--anyway"]), "brief codebase --anyway");
  assert.equal(personOnlyStep("architecture", ["--propose"]), null);
});

test("sources trust --tracked takes the committed documents VibeGraph reads and leaves the uncommitted ones", () => {
  const tmp = mkdtempSync(join(tmpdir(), "vg-tracked-"));
  try {
    mkdirSync(join(tmp, "docs"));
    mkdirSync(join(tmp, "logs"));
    writeFileSync(join(tmp, "README.md"), "# Demo\n\nWhat it does.\n");
    writeFileSync(join(tmp, "docs/design.md"), "# Design\n\nWhere things run.\n");
    writeFileSync(join(tmp, "logs/report.md"), "# Generated\n\nA nightly report.\n");
    const git = (...a) => execFileSync("git", ["-C", tmp, ...a], { stdio: "ignore" });
    git("init", "-q");
    git("add", "README.md", "docs/design.md");
    git("-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "docs");
    const t = trackedToTrust(tmp);
    assert.deepEqual([...t.take].sort(), ["README.md", "docs/design.md"]);
    assert.equal(t.left, 1, "the uncommitted report is left as it was");
    assert.equal(decideDocTrust(tmp, t.take, true, { who: "a person", via: "terminal" }).ok, true);
    assert.deepEqual(trustedDocFiles(tmp).map((f) => f.slice(tmp.length + 1)).sort(), ["README.md", "docs/design.md"]);
    assert.equal(evidenceOf(tmp, { files: {} }, 0).documents, 2, "the evidence count sees them");
    assert.equal(trackedToTrust(join(tmpdir(), "no-such-repo-here")), null, "outside git it says so");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
