// WHAT A BOX'S PANEL SAYS (2026-12-10, a field review: "call is vague, headers
// is vague"). Fixture test/fixtures/system/file_ops_demo: a page starts a
// worker, a test reads the worker's text, a build lists it, an installer
// copies a script, a launcher runs it. Pinned: a script handled as a FILE is
// never said to run, while whatever executes what it reads still is; the join
// is kept; `$HOME` binds no store; the header sentence rides the GUI's copy of
// the model only, never an export or the box's facts; a ratified scope's words
// are found for a row the code already draws.
//
//   npm run test:box-detail
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { withProjectWords } from "../src/server/operation_vocab.ts";
import { fileOpOf } from "../src/server/file_ops.ts";
import { ABOUT_MAX_FILES, boxAbout, firstSentence } from "../src/server/box_about.ts";
import { crossingHead } from "../src/server/thread_contract.ts";
import { nodeIO, scopeWhat } from "../src/shared/node_io.ts";

const ROOT = "test/fixtures/system/file_ops_demo";
const WORKER = "cluster:cli-web-worker:.";
const PYTHON = "cluster:cli-python:.";
const SHELL = "cluster:scripts:.";
let hops, model;
before(() => {
  const env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  const crossings = buildCrossingIndex(env);
  hops = crossings.all.filter((c) => c.kind === "command");
  model = archModelForEnvelope(env, buildStackIndex(env, ROOT), crossings, ROOT, undefined, { applyStore: false });
});

test("a script read, copied or listed is a file; one that is executed is a run; every join is kept", () => {
  assert.deepEqual(hops.map((h) => [h.file, h.callee, h.path, h.fileOp ?? "runs"]), [
    ["checks/reader.test.mjs", "fs.readFileSync", "ui/reader-worker.js", "read"], // through path.join
    ["checks/reader.test.mjs", "vm.runInContext", "ui/reader-worker.js", "runs"], // it executes what it reads
    ["ui/index.html", "Worker", "ui/reader-worker.js", "runs"],
    ["tools/build.py", "dict.fromkeys", "ui/reader-worker.js", "name"],
    ["tools/launch.py", "list", "tools/job.py", "runs"], // the function also starts a process: the list may be what it runs
    ["tools/launch.py", "subprocess.run", "tools/job.py", "runs"],
    ["tools/install.sh", "cp", "tools/job.py", "copy"],
    ["tools/install.sh", "cp", "$HOME/daily/job.py", "copy"],
  ]);
  assert.ok(hops.every((h) => h.targets.length === 1), "a change to the script still reaches all of them");
  const read = hops.find((h) => h.fileOp === "read");
  assert.equal(crossingHead(read), "reads the file `ui/reader-worker.js`");
  assert.match(read.note, /handles the file and does not start it/);
  assert.equal(crossingHead(hops.find((h) => h.callee === "subprocess.run")), "runs `tools/job.py`");
});

test("one call at a time: modes, wrappers and what stays a run", () => {
  const op = (callTarget, args, opts = {}) => fileOpOf({ type: "call", callTarget, args }, opts.path ?? "a/b.py", { shell: !!opts.shell, siblings: () => opts.siblings ?? [] });
  assert.equal(op("open", ['"a/b.py"']), "read");
  assert.equal(op("open", ['"a/b.py"', '"rb"']), "read");
  assert.equal(op("open", ['"a/b.py"', '"w"']), null, "a write is not called a read");
  assert.equal(op("shutil.copy", ['"a/b.py"', "out"]), "copy");
  assert.equal(op("fs.existsSync", ['"a/b.py"']), "name");
  assert.equal(op("exec", ['open("a/b.py").read()']), null);
  assert.equal(op("cur.executescript", ['open("a/b.sql").read()'], { path: "a/b.sql" }), null);
  assert.equal(op("list", ['["python3", "a/b.py"]']), null, "a command line in a list");
  assert.equal(op("list", ['["a/b.py"]'], { siblings: [{ type: "call", callTarget: "subprocess.run" }] }), null);
  assert.equal(op("python3", ["a/b.py"], { shell: true }), null);
  assert.equal(op("somethingElse", ['"a/b.py"']), null, "an unknown call may run it");
});

test("the map says file, not exec, and the file's text flows to the one that takes it", () => {
  const edge = (from, to) => model.edges.find((e) => e.from === from && e.to === to);
  const named = edge(PYTHON, WORKER), copied = edge(SHELL, PYTHON);
  assert.deepEqual([named.protocol, named.fileOp], ["names file", "name"]);
  assert.deepEqual([copied.protocol, copied.fileOp, copied.count], ["copies file", "copy", 2]);
  assert.equal(copied.channels?.interaction?.value, "call", "not a command");
  const row = nodeIO(model, SHELL).in.find((r) => r.node === PYTHON);
  assert.equal(row?.op, "read", "the installer takes the script's text in");
  assert.match(row.text, /tools\/job\.py/, "the row carries the call as the code spells it");
  assert.equal(nodeIO(model, SHELL).process.some((p) => /run/i.test(p.label)), false, "copying a script runs nothing");
});

test("$HOME is the machine's: a constant of that name in a page's script binds no store", () => {
  assert.equal(model.nodes.find((n) => n.id === "tool:site/"), undefined);
});

test("a file's first sentence: as written, without licence lines; nothing to say is null", () => {
  const js = (s) => firstSentence(s, "javascript")?.text ?? null;
  assert.equal(js("// Reads orders, e.g. the late ones. Then stops.\nrun();\n"), "Reads orders, e.g. the late ones.");
  assert.equal(js("// SPDX-License-Identifier: MIT\n// Sends the weekly\n// report\n//\n// More.\n"), "Sends the weekly report");
  assert.equal(js("// --------\nrun();\n"), null);
  assert.equal(js("run();\n"), null);
  assert.ok(js(`// ${"many words ".repeat(60)}\n`).length <= 202);
});

test("the header is the GUI's only: not on a box of many files, not in the model, the facts or an export", () => {
  const shown = withProjectWords(model, ROOT);
  assert.deepEqual(shown.about[WORKER], [{ file: "ui/reader-worker.js", line: 2, text: "The text reader, off the page's thread: it parses what the page posts and answers with the words it found." }]);
  assert.equal(shown.about[PYTHON].length, ABOUT_MAX_FILES);
  assert.equal(model.about, undefined);
  assert.equal(JSON.stringify(nodeIO(shown, WORKER)).includes("The text reader"), false, "what vibegraph_node_io answers from");
  const many = { ...model, nodes: model.nodes.map((n) => n.id === PYTHON ? { ...n, entryPoints: [...n.entryPoints, "tools/extra.py:main"] } : n) };
  assert.equal(boxAbout(many, () => ["# Says something about itself."])[PYTHON], undefined);

  const tmp = mkdtempSync(join(tmpdir(), "vg-box-"));
  try {
    cpSync(ROOT, join(tmp, "p"), { recursive: true });
    for (const flag of [[], ["--architecture"]]) {
      const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", "export", ...flag, join(tmp, "p")], { encoding: "utf-8" });
      assert.equal(r.status, 0, r.stderr);
    }
    const dir = join(tmp, "p", ".vibegraph", "knowledge");
    const arch = readdirSync(dir).filter((f) => /^architecture/.test(f));
    assert.ok(arch.length, "the export wrote the architecture");
    for (const f of arch) assert.equal(/The text reader, off|"about"/.test(readFileSync(join(dir, f), "utf-8")), false, f);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("a ratified scope's words are found for a row the code draws; a proposal's are not", () => {
  const row = { node: PYTHON, what: "the script the scheduler starts", evidence: ["tools/install.sh:4"] };
  const ratified = { summary: "s", words: [], in: [row], out: [] };
  assert.deepEqual(scopeWhat({ scope: { ratified } }, "in", PYTHON), { what: row.what, inferred: false, stale: false });
  assert.equal(scopeWhat({ scope: { ratified } }, "out", PYTHON), null);
  assert.equal(scopeWhat({ scope: { proposed: ratified } }, "in", PYTHON), null);
  assert.equal(scopeWhat({ scope: { ratified: { ...ratified, stale: true, in: [{ ...row, evidence: [] }] } } }, "in", PYTHON).inferred, true);
});
