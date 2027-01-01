// The integrity kinds a field review found missing (2026-10-30,
// src/server/integrity_checks.ts, command_check.ts, arch_checks.ts layer
// options, constraint_grammar.ts import-only scope): `precedes`, `command`,
// `layer` with siblings / allowTests, `import-only` inside functions, and
// `__future__` read as the standard library. Fixture
// test/fixtures/rules/integrity_demo.
//
//   npm run test:integrity-checks
import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runConstraintChecks } from "../scripts/cli/check.mjs";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { checkStatedRules } from "../src/server/constraint_report.ts";
import { findingsOf } from "../scripts/cli/hook_findings.mjs";
import { writePath, checkIntegrity } from "../src/server/integrity_checks.ts";
import { classifyTool } from "../src/shared/stack_taxonomy.ts";
import { validateConstraintInput } from "../src/server/constraint_store.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test/fixtures/rules/integrity_demo");
let env;
before(() => { env = buildPolyglotEnvelope(FIXTURE).envelope; });
const rule = (id, check, source = "human") => ({ id, kind: "invariant", text: "a rule", scope: { all: true }, source, createdAt: "2026-10-30T00:00:00Z", check });
const run = (rules, commands) => {
  const r = checkStatedRules({ envelope: env, root: FIXTURE, constraints: rules, ...(commands ? { commands } : {}) });
  return Object.fromEntries(r.results.map((x) => [x.id, x]));
};

test("a write's path, project-relative, from where the code spells it", () => {
  assert.deepEqual(writePath("tools/edit.py", "<file>/../../data/{slug}.json"), { path: "data/*.json", base: "file" });
  assert.deepEqual(writePath("tools/edit.py", "<cwd>/out/x.txt"), { path: "out/x.txt", base: "cwd" });
  assert.equal(writePath("tools/edit.py", "<home>/.cache/x"), null, "outside the project");
  assert.equal(writePath("a.py", "<file>/../../../x"), null, "above the project");
});

test("precedes: a write needs the call first in its block, or at every call of its function", () => {
  const r = run([rule("p", { rule: "precedes", before: "archive", writes: "data/**" })]).p;
  // 2026-11-04 (h003): read violated until the facts' queries became
  // three-valued. Neither write has archive spelled before it, but main calls
  // update() first, and update calls archive: a wrapper, so by the verb's own
  // claim ("a call to archive runs first") the absence is not known. The rule's
  // intent (archive THIS record) is outside what the verb reads: it never ties
  // the call's argument to the written path. A recall loss, measured as such.
  assert.equal(r.verdict, "unverifiable", r.reason);
  assert.deepEqual(r.offenders, []);
  assert.match(r.reason, /update_sometimes\.fn\/p_write_text\.call/);
  assert.match(r.reason, /a call before them may be it/);
  assert.match(r.reason, /whose path the code does not spell/, "what it could not follow is said");
  const none = run([rule("q", { rule: "precedes", before: "archive", writes: "build/**" })]).q;
  assert.equal(none.verdict, "unverifiable", "no write under the glob: not a pass");
});

test("command: runs only when asked, only for a reviewed rule, and its exit status is the verdict", () => {
  const rules = [rule("bad", { rule: "command", run: "exit 3", when: ["data/**"] }), rule("ok", { rule: "command", run: "exit 0" }), rule("agent", { rule: "command", run: "exit 0" }, "agent")];
  const quiet = run(rules);
  assert.equal(quiet.bad.verdict, "unverifiable", "not asked: not run");
  const ran = run(rules, { changed: null });
  assert.equal(ran.bad.verdict, "violated");
  assert.match(ran.bad.reason, /exited 3/);
  assert.equal(ran.ok.verdict, "pass");
  assert.equal(ran.agent.verdict, "unverifiable", "an agent-stated command is never run");
  assert.match(ran.agent.reason, /only once a person ratifies it/);
  // 2026-11-04 (the verdict audit): not run checked nothing, so it is not a pass
  const notRun = run(rules, { changed: ["lib/store.py"] }).bad;
  assert.equal(notRun.verdict, "unverifiable", "nothing it watches changed: not run, and not a pass");
  assert.match(notRun.reason, /not run: no file it watches/);
  assert.ok(findingsOf({ results: [ran.bad] }).every((f) => f.gates), "a reviewed command's failure blocks the stop hook");
  // 2026-11-05: a command the shell could not run checked nothing (a machine without
  // the project's tools); read as violated it blocked every session at stop
  const missing = run([rule("gone", { rule: "command", run: "no-such-tool-vg check" }), rule("noexec", { rule: "command", run: "exit 126" })], { changed: null });
  for (const id of ["gone", "noexec"]) {
    assert.equal(missing[id].verdict, "unverifiable", id);
    assert.match(missing[id].reason, /could not be run here/);
  }
  assert.ok(!findingsOf({ results: [missing.gone] }).some((f) => f.gates), "and blocks nothing");
  assert.ok(!validateConstraintInput({ kind: "invariant", text: "x", scope: { all: true }, check: { rule: "command", run: "a\nb" } }).ok, "one line");
});

test("layer: siblings: false forbids the layer's own other files, allowTests exempts its tests, __future__ is the standard library", () => {
  const r = run([
    rule("strict", { rule: "layer", files: ["tools/"], mayImport: ["lib/"], siblings: false, allowTests: true }),
    rule("plain", { rule: "layer", files: ["tools/"], mayImport: ["lib/"] }),
  ]);
  assert.equal(r.strict.verdict, "violated");
  assert.deepEqual(r.strict.offenders, ["tools/edit.py:7 imports tools.helpers (tools/helpers.py)"], "test_edit.py importing the tool it tests is exempt");
  assert.equal(r.plain.verdict, "pass", `${r.plain.reason}: \`from __future__ import annotations\` is allowed`);
  assert.deepEqual(classifyTool("python", "__future__"), { role: "runtime", origin: "stdlib" });
});

test("import-only, scope: function: an optional dependency imported at module level is an offender", () => {
  const r = run([rule("y", { rule: "import-only", tool: "yaml", files: ["lib/"], scope: "function" })]).y;
  assert.equal(r.verdict, "violated");
  assert.deepEqual(r.offenders, ["lib/other.py"], "lib/store.py imports it inside load()");
});

test("role-only: every tool of a role, not one function", () => {
  const r = run([rule("r", { rule: "role-only", role: "http-client", files: ["lib/net.py"] })]).r;
  assert.equal(r.verdict, "violated", r.reason);
  assert.deepEqual(r.offenders, ["lib/other.py uses urllib"]);
  assert.ok(!validateConstraintInput({ kind: "invariant", text: "x", scope: { all: true }, check: { rule: "role-only", role: "network", files: ["a/"] } }).ok, "a role the stack index knows");
});

test("env-declared: every read declared by name; a file that holds values is never read", () => {
  const r = run([rule("e", { rule: "env-declared", in: ["docker-compose.yml"] }), rule("s", { rule: "env-declared", in: [".env"] })]);
  assert.equal(r.e.verdict, "violated", r.e.reason);
  assert.deepEqual(r.e.offenders, ["lib/net.py:6 reads TIMEOUT"], "API_URL is declared");
  assert.equal(r.s.verdict, "unverifiable");
  assert.match(r.s.reason, /holds values, so it is never read/);
});

test("append-only and generated-by read the working tree's changes against HEAD", () => {
  const p = mkdtempSync(join(tmpdir(), "vg-integrity-"));
  try {
    cpSync(FIXTURE, p, { recursive: true });
    mkdirSync(join(p, "dist"));
    writeFileSync(join(p, "dist/out.json"), "[{}]\n");
    const git = (...a) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...a], { cwd: p, stdio: "ignore" });
    git("init", "-q"); git("add", "-A", "-f"); git("commit", "-q", "-m", "base");
    mkdirSync(join(p, ".vibegraph"));
    writeFileSync(join(p, ".vibegraph/constraints.json"), JSON.stringify({ version: "1", constraints: [
      rule("a", { rule: "append-only", files: ["logs/"] }),
      rule("g", { rule: "generated-by", outputs: "dist/**", by: ["tools/build.py"], inputs: ["data/**"] }),
      // tools/edit.py (save) and lib/store.py (shutil.copy) write to a path the code does not
      // spell; naming every such writer leaves nothing that could be writing dist/ unseen
      rule("g2", { rule: "generated-by", outputs: "dist/**", by: ["tools/build.py", "tools/edit.py", "lib/store.py"], inputs: ["data/**"] }),
    ] }));
    const check = () => Object.fromEntries(runConstraintChecks({ root: p, uncommitted: true }).results.map((x) => [x.id, x]));
    writeFileSync(join(p, "logs/ledger.log"), "one\ntwo\nthree\n");
    let r = check();
    assert.equal(r.a.verdict, "pass", r.a.reason);
    // 2026-11-04 (the verdict audit): a write outside the generator that could be to the outputs leaves it open
    assert.equal(r.g.verdict, "unverifiable", r.g.reason);
    assert.match(r.g.reason, /outside the generator have a path the code does not spell/);
    assert.equal(r.g2.verdict, "pass", r.g2.reason);
    assert.match(r.g2.reason, /1 write\(s\) the code spells, each from the generator; \d+ changed file\(s\) compared/);
    assert.equal(run([rule("g2", { rule: "generated-by", outputs: "dist/**", by: ["tools/build.py", "tools/edit.py", "lib/store.py"], inputs: ["data/**"] })]).g2.verdict,
      "unverifiable", "no change set: whether the outputs move with their inputs was not checked");
    writeFileSync(join(p, "logs/ledger.log"), "one\n2\nthree\n");
    writeFileSync(join(p, "data/a.json"), "{\"x\": 1}\n");
    r = check();
    assert.equal(r.a.verdict, "violated");
    assert.deepEqual(r.a.offenders, ["logs/ledger.log (changed above its end)"]);
    assert.equal(r.g.verdict, "violated");
    assert.deepEqual(r.g.offenders, ["data/a.json changed and `dist/**` was not regenerated"]);
    const quiet = run([rule("a", { rule: "append-only", files: ["logs/"] })]).a;
    assert.equal(quiet.verdict, "unverifiable", "no delta, no verdict");
  } finally { rmSync(p, { recursive: true, force: true }); }
});

// 2026-11-04 (the verdict audit, reviews/verdict-audit/AUDIT.md): a pass needs
// the evidence the claim needs, or it is unverifiable
test("no pass on missing evidence: computed env reads, roles nobody knows, undecided writes", () => {
  const env = (computed) => checkIntegrity({
    irFiles: { "app.py": { nodes: [], envReads: [{ name: "PORT", line: 1, form: "index" }], ...(computed ? { envComputed: [{ line: 2, form: "index" }] } : {}) } },
    readText: (p) => (p === ".env.example" ? "PORT=\n" : null),
  }, { rule: "env-declared", in: [".env.example"] });
  assert.equal(env(false).verdict, "pass");
  assert.equal(env(true).verdict, "unverifiable");
  assert.match(env(true).reason, /1 read\(s\) whose name is computed at run time/);

  const role = (roles) => checkIntegrity({ importsByFile: { "a.py": ["mystery"] }, toolRoles: roles, externalCalls: [] }, { rule: "role-only", role: "db", files: ["db/"] });
  assert.equal(role({ mystery: "unknown" }).verdict, "unverifiable", "no tool known to be a db, and one tool of unknown role");
  assert.equal(role({ mystery: "utility" }).verdict, "pass", "every role known, none a db");

  const write = (fsPath) => ({ id: `module/w${fsPath ? "a" : "b"}.fn/w.call`, type: "call", parentId: "module/w.fn", line: 3, effectKind: "fs", effectOp: "write", ...(fsPath ? { fsPath } : {}) });
  const prec = (nodes) => checkIntegrity({ irFiles: { "w.py": { nodes: [{ id: "module/w.fn", type: "function_def", name: "w", line: 1 }, ...nodes] } }, references: [] },
    { rule: "precedes", before: "lock", writes: "data/**" });
  assert.equal(prec([write("<file>/../data/x.json"), write(undefined)]).verdict, "unverifiable", "an unspelled write could be under the glob");
});
