// A drafted check must be about its rule, a check the code already breaks
// widely waits for a person, and a rule no person has reviewed advises rather
// than blocks (2026-10-30, src/server/check_relevance.ts, check_menu.ts,
// constraint_store.rulesMayBlock; from a field review of rule drafting).
// Fixture test/fixtures/python_layout/shim_demo, copied.
//
//   npm run test:rule-relevance
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { irrelevantCheck, violationNeedsReview, roleOfTool, MAX_DRAFT_OFFENDERS } from "../src/server/check_relevance.ts";
import { CHECK_MENU } from "../src/server/check_menu.ts";
import { CHECK_RULES } from "../src/server/constraint_grammar.ts";
import { run1Registry } from "../src/server/quality/verbs/index.ts";
import { validateConstraintInput } from "../src/server/constraint_store.ts";
import { runConstraintChecks } from "../scripts/cli/check.mjs";
import { findingsOf } from "../scripts/cli/hook_findings.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let tmp, proj;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-relevance-"));
  proj = join(tmp, "shim_demo");
  cpSync(join(ROOT, "test/fixtures/python_layout/shim_demo"), proj, { recursive: true });
});
after(() => rmSync(tmp, { recursive: true, force: true }));
const cli = (...args) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "scripts/cli/main.mjs"), ...args], { cwd: ROOT, encoding: "utf-8" });
const rules = () => JSON.parse(readFileSync(join(proj, ".vibegraph/constraints.json"), "utf8")).constraints;

test("a check is about its rule when the rule names its subject, or its tool's role", () => {
  assert.match(irrelevantCheck({ rule: "import-only", tool: "git", files: ["core/archive.py"] }, ["Archive a record before editing it"], roleOfTool), /about git/);
  assert.match(irrelevantCheck({ rule: "callers-only", target: "urlopen", files: ["net/http.py"] }, ["No test touches the network"], roleOfTool), /about urlopen/);
  assert.equal(irrelevantCheck({ rule: "callers-only", target: "urllib.request.urlopen", files: ["net/http.py"] }, ["No test touches the network"], roleOfTool), null, "urllib is an http client: the rule names its role");
  assert.equal(irrelevantCheck({ rule: "payload-keys", target: "postIngest", require: ["ts"] }, ["Every reading the gateway posts keeps its keys"]), null, "posts names post");
  assert.equal(irrelevantCheck({ rule: "layer", files: ["tools/"], mayImport: ["lib/"] }, ["Tools never import tools"]), null, "no single subject: not tested");
});

test("a violated check waits for a person when it breaks in many places or outside the rule's files", () => {
  const many = Array.from({ length: MAX_DRAFT_OFFENDERS + 1 }, (_, i) => `a${i}.py:module/f.fn/x.call`);
  assert.match(violationNeedsReview(many, ["a0.py"]), /4 sites/);
  assert.equal(violationNeedsReview(["lib/a.py:module/f.fn/x.call"], ["lib/"]), null);
  assert.match(violationNeedsReview(["tests/test_net.py:module/t.fn/x.call"], ["lib/"]), /outside the rule's own files \(tests\/test_net\.py\)/);
});

test("the draft prompt's menu offers every verb the grammar and the Run 1 registry know, each a valid shape", () => {
  const menu = new Set(CHECK_MENU.map((m) => m.rule));
  for (const r of CHECK_RULES) assert.ok(menu.has(r), `${r} is on the menu`);
  for (const r of run1Registry().rules()) assert.ok(menu.has(r), `${r} is on the menu`);
  const fill = (shape) => JSON.parse(shape.replace(/"<[^>]*\/>"/g, '"lib/"').replace(/"<[^>]*>"/g, '"x"'));
  for (const m of CHECK_MENU) {
    const v = validateConstraintInput({ kind: "invariant", text: "a rule", scope: { all: true }, check: fill(m.shape) });
    assert.ok(v.ok, `${m.rule}: ${v.error}`);
  }
});

test("constraints add --as agent: an off-topic check is dropped, a widely broken one is proposed on the rule", () => {
  const off = cli("constraints", "add", proj, "--as", "agent", "--kind", "invariant", "--text", "Archive a record before editing it", "--all",
    "--check", JSON.stringify({ rule: "import-only", tool: "pathlib", files: ["tools/run.py"] }));
  assert.equal(off.status, 0, off.stdout + off.stderr);
  assert.match(off.stderr, /its check was dropped: its check is about pathlib/);
  assert.equal(rules()[0].check, undefined, "stored as prose");
  const broken = cli("constraints", "add", proj, "--as", "agent", "--kind", "invariant", "--text", "Only the text helpers call stem", "--files", "src/shimpkg/textops.py",
    "--check", JSON.stringify({ rule: "callers-only", target: "stem", files: ["src/shimpkg/textops.py"] }));
  assert.equal(broken.status, 0, broken.stdout + broken.stderr);
  assert.match(broken.stderr, /its check is proposed on c2 \(p1\), not stored with it: it fails outside the rule's own files \(tools\/run\.py\)/);
  const c2 = rules().find((c) => c.id === "c2");
  assert.equal(c2.check, undefined);
  assert.deepEqual(c2.proposals?.[0]?.patch?.check, { rule: "callers-only", target: "stem", files: ["src/shimpkg/textops.py"] });
});

test("an agent-stated rule no person has ratified advises: check exits 0 and the hooks do not block; ratified, it blocks", () => {
  const p = join(tmp, "advice");
  cpSync(join(ROOT, "test/fixtures/python_layout/shim_demo"), p, { recursive: true });
  mkdirSync(join(p, ".vibegraph"), { recursive: true });
  const write = (source) => writeFileSync(join(p, ".vibegraph/constraints.json"), JSON.stringify({ version: "1", constraints: [{
    id: "c1", kind: "invariant", text: "Only the text helpers call stem", scope: { all: true }, source, createdAt: "2026-10-30T00:00:00Z",
    check: { rule: "callers-only", target: "stem", files: ["src/shimpkg/textops.py"] },
  }] }));
  write("agent");
  const advice = runConstraintChecks({ root: p });
  assert.equal(advice.results[0].verdict, "violated");
  assert.equal(advice.exitCode, 0, "an unreviewed rule never sets the exit code");
  assert.equal(advice.advisory, 1);
  assert.ok(findingsOf(advice).every((f) => !f.gates), "the hooks report it, they do not block");
  assert.match(findingsOf(advice)[0].reason, /agent-stated, not yet ratified/);
  write("human");
  const reviewed = runConstraintChecks({ root: p });
  assert.equal(reviewed.exitCode, 1);
  assert.ok(findingsOf(reviewed).some((f) => f.gates));
});
