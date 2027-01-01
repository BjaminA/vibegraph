// A pass over a file the parser could not read is unverifiable (2026-11-04,
// the verdict audit: every verb that reads the IR took a failed or partly read
// file's silence as evidence).
//
//   npm run test:check-coverage
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConstraintChecks } from "../scripts/cli/check.mjs";
import { coverageGap, unreadFiles } from "../src/server/check_coverage.ts";

let base;
before(() => { base = mkdtempSync(join(tmpdir(), "vg-cover-")); process.env.VG_CACHE_DIR = join(base, "cache"); });
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

const rule = (id, check) => ({ id, kind: "invariant", text: id, scope: { all: true }, source: "human", createdAt: "2026-11-04T00:00:00.000Z", check });

function project(name, files, constraints) {
  const root = join(base, name);
  for (const [rel, text] of Object.entries(files)) { mkdirSync(join(root, rel, ".."), { recursive: true }); writeFileSync(join(root, rel), text); }
  mkdirSync(join(root, ".vibegraph"), { recursive: true });
  writeFileSync(join(root, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints }));
  return runConstraintChecks({ root });
}
const verdict = (r, id) => r.results.find((x) => x.id === id);

const GOOD = {
  "app/net.py": "import requests\n\n\ndef fetch(url):\n    return requests.get(url)\n",
  "app/main.py": "from app.net import fetch\n\n\ndef main():\n    return fetch('x')\n",
  "web/page.ts": "export function page(): string {\n  return 'ok'\n}\n",
};
const RULES = [
  rule("only-net", { rule: "import-only", tool: "requests", files: ["app/net.py"] }),
  rule("callers", { rule: "callers-only", target: "fetch", files: ["app/main.py"] }),
];

test("with every file read, the rules pass", () => {
  const r = project("good", GOOD, RULES);
  assert.equal(verdict(r, "only-net").verdict, "pass");
  assert.equal(verdict(r, "callers").verdict, "pass");
});

test("a Python file that failed to parse makes a Python rule's pass unverifiable, naming it", () => {
  const r = project("broken", { ...GOOD, "app/legacy.py": "import requests\ndef old(:\n    print 'py2'\n" }, RULES);
  for (const id of ["only-net", "callers"]) {
    const v = verdict(r, id);
    assert.equal(v.verdict, "unverifiable", `${id}: ${v.reason}`);
    assert.match(v.reason, /app\/legacy\.py \(could not be parsed\)/);
    assert.match(v.reason, /NOT treated as satisfied/);
  }
});

test("a violation found in what was read stands", () => {
  const r = project("violated", { ...GOOD, "app/other.py": "import requests\n", "app/legacy.py": "def old(:\n" }, RULES);
  assert.equal(verdict(r, "only-net").verdict, "violated");
});

test("a partly read file counts only for a rule in its language", () => {
  const files = { "app/net.py": "", "app/x.py": "", "web/broken.ts": "" };
  const unread = unreadFiles({ "app/net.py": { language: "python", nodes: [{ type: "import", module: "requests", names: ["requests"] }] },
    "web/broken.ts": { language: "typescript", degraded: { dropped: 3, note: "x" }, nodes: [] } }, { "app/x.py": "SyntaxError" });
  assert.deepEqual(unread.map((u) => `${u.file}|${u.why}`), ["app/x.py|could not be parsed", "web/broken.ts|partly read, 3 construct(s) dropped"]);
  const irs = { "app/net.py": { language: "python", nodes: [{ type: "import", module: "requests", names: ["requests"] }] }, "web/broken.ts": { language: "typescript", nodes: [] } };
  const gap = coverageGap(irs, unread, "import-only", { rule: "import-only", tool: "requests", files: ["app/net.py"] });
  assert.deepEqual(gap.map((u) => u.file), ["app/x.py"], "the TypeScript file says nothing about a Python import; the failed file has no language, so it counts");
  assert.deepEqual(coverageGap(irs, unread, "append-only", { rule: "append-only", files: ["x"] }), [], "a rule that reads a change set is not gated");
  assert.deepEqual(coverageGap(irs, unread, "not-in-loop", { rule: "not-in-loop", target: "x" }, ["app/net.py"]).length, 0, "a thread's verdict: only the files it walks");
  void files;
});

// h002 (2026-11-04): one answer to "what was read", carried on the facts every
// path builds (check, work-run pre-checks, the in-band edit check, plan check).
test("the facts carry what was not fully read, from the same status the coverage ledger gives", async () => {
  const { buildQualityFacts } = await import("../src/server/quality/facts.ts");
  const { readStatus } = await import("../src/server/read_status.ts");
  const files = {
    "app/net.py": { language: "python", nodes: [] },
    "web/broken.ts": { language: "typescript", degraded: { dropped: 2 }, nodes: [] },
  };
  const envelope = { files, threads: [], entryPoints: [] };
  const withErrors = buildQualityFacts({ envelope, root: base, commit: "t", parseErrors: { "app/x.py": "SyntaxError" } });
  assert.deepEqual(withErrors.coverage.unread.map((u) => u.file), ["app/x.py", "web/broken.ts"]);
  assert.equal(withErrors.coverage.parseErrorsKnown, true);
  const irOnly = buildQualityFacts({ envelope, root: base, commit: "t" });
  assert.deepEqual(irOnly.coverage.unread.map((u) => u.file), ["web/broken.ts"], "without the loader, the IR marks alone");
  assert.equal(irOnly.coverage.parseErrorsKnown, false, "and it says the parse failures were not known");
  assert.deepEqual(["app/net.py", "web/broken.ts", "app/x.py", "gone.py"].map((p) => readStatus(p, files, { "app/x.py": "e" })),
    ["parsed", "partial", "parse-error", "not-parsed"]);
});

// h004 (2026-11-04): the verbs' own dispatch reads coverage, so a path that
// calls a verb without the evaluator (work-run pre-checks, the in-band edit
// check, plan check) cannot pass over a file that was not fully read.
test("each dispatcher reads coverage: stated rules, stack policies, and Run 1 verbs on their thread", async () => {
  const { buildQualityFacts } = await import("../src/server/quality/facts.ts");
  const { checkConstraint } = await import("../src/server/constraint_grammar.ts");
  const { checkPolicyClause } = await import("../src/server/policy_check.ts");
  const { newRegistry } = await import("../src/server/quality/verbs/index.ts");
  const files = {
    "app.py": { language: "python", modulePath: "app", nodes: [
      { id: "module/requests.import", type: "import", module: "requests", names: ["requests"], line: 1 },
      { id: "module/main.fn", type: "function_def", name: "main", params: ["x"], paramTypes: { x: "int" }, line: 3 },
    ] },
    "lib.py": { language: "python", modulePath: "lib", degraded: { dropped: 2 }, nodes: [] },
  };
  const thread = (reached) => ({ entryPointId: "app.py:main", seed: { file: "app.py", irNodeId: "module/main.fn", qualifiedName: "main" }, nodes: [], edges: [], filesReached: reached });
  const facts = (reached, over = {}) => buildQualityFacts({ envelope: { files, threads: [thread(reached)], entryPoints: [{ id: "app.py:main", kind: "cli", file: "app.py" }] }, root: base, commit: "t", ...over });

  const only = checkConstraint(facts(["app.py"]), { rule: "import-only", tool: "requests", files: ["app.py"] });
  assert.equal(only.verdict, "unverifiable", only.reason);
  assert.match(only.reason, /lib\.py \(partly read, 2 construct\(s\) dropped\)/);

  const policy = checkPolicyClause(facts(["app.py"]), { rule: "stack-policy", policy: "forbid", tool: "httpx", allowed: [] });
  assert.equal(policy.verdict, "unverifiable", "nobody imports httpx in what was read; lib.py could");

  const registry = newRegistry();
  const annotated = { rule: "annotated", at: "entry-point" };
  const inWalk = registry.run(facts(["app.py", "lib.py"], { entryPointId: "app.py:main" }), annotated);
  assert.equal(inWalk.verdict, "unverifiable", "the thread walks lib.py, which was not fully read");
  assert.equal(inWalk.cause, "precondition");
  const outside = registry.run(facts(["app.py"], { entryPointId: "app.py:main" }), annotated);
  assert.equal(outside.verdict, "pass", "a thread verdict reads only the files the thread walks");
});

// 2026-11-20 (a field project: check exited 2 on eleven rules for five partly read
// files, four of them shell and SQL): for import-only, callers-only and role-only,
// the rule's files are its ALLOW-LIST, where the thing is permitted, not what the
// rule is about. Their languages were added to the rule's, so a shell script under
// the allowed folder blocked a rule about an npm package it cannot import.
test("an allow-list folder's other languages do not block a rule about an import", () => {
  const irs = {
    "backend/s3.mjs": { language: "typescript", nodes: [{ type: "import_from", module: "@aws-sdk/client-s3", names: ["S3Client"] }] },
    "backend/run.sh": { language: "bash", degraded: { dropped: 1, note: "x" }, nodes: [] },
    "backend/schema.sql": { language: "sql", degraded: { dropped: 1, note: "x" }, nodes: [] },
    "web/half.ts": { language: "typescript", degraded: { dropped: 2, note: "x" }, nodes: [] },
  };
  const unread = unreadFiles(irs, {});
  const clause = { rule: "import-only", tool: "@aws-sdk/client-s3", files: ["backend/"], allowTests: true };
  assert.deepEqual(coverageGap(irs, unread, "import-only", clause).map((u) => u.file), ["web/half.ts"],
    "the partly read TypeScript file could hold the import and still counts; the shell and SQL files cannot");
  // a rule that names nothing the IR can place stays conservative: every language counts
  assert.equal(coverageGap(irs, unread, "role-only", { rule: "role-only", role: "model-api", files: ["backend/"] }).length, 3);
  // layer's files are its SUBJECT, not an allow-list: their languages still count.
  // 2026-12-21: and ONLY its files can hide one of its imports, so an unread file
  // outside the layer (web/half.ts) no longer counts (it had made a layer over one
  // folder unverifiable over every partly read file in the project).
  assert.deepEqual(coverageGap(irs, unread, "layer", { rule: "layer", files: ["backend/"], mayImport: [] }).map((u) => u.file).sort(),
    ["backend/run.sh", "backend/schema.sql"]);
});
