// h029, the tool-written context file (scripts/cli/context_file.mjs): the
// stated rules' places written into CLAUDE.md, every place in each rule's
// scope, with no task to rank by. The project has the D1 shape: one `__all__`
// rule and the name defined in several modules, one of them out of scope.
//
//   npm run test:context-file
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runContextFile, contextFileBlock, ruleHead, withBlock, RULES_BEGIN, RULES_END } from "../scripts/cli/context_file.mjs";
import { rulePlaces, ruleAnchors, anchorNames } from "../src/server/rule_anchors.ts";

let base, root;
const rule = (id, scope, text, extra = {}) => ({ id, kind: "invariant", text, scope, source: "human", createdAt: "2026-12-04T00:00:00.000Z", ...extra });
const RULES = [
  rule("c57", { files: ["app/"] }, "Treat `__all__` membership as a compatibility contract; a new public symbol goes in its module's list."),
  rule("c9", { files: ["app/"] }, "Every job name stays upper-cased."),
  rule("c4", { files: ["app/"] }, "Never call `missing_thing` directly."),
];
const MAINTAINER = "# Agent guide\n\nTreat `__all__` membership as a compatibility contract.\n";

before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-ctxfile-"));
  root = join(base, "proj");
  process.env.VG_CACHE_DIR = join(base, "cache");
  mkdirSync(join(root, "app/sub"), { recursive: true });
  mkdirSync(join(root, "tools"));
  mkdirSync(join(root, ".vibegraph"));
  writeFileSync(join(root, "app/__init__.py"), '__all__ = ["run_job"]\n');
  writeFileSync(join(root, "app/zeta.py"), 'def helper():\n    return 1\n\n\n__all__ = ["helper"]\n');
  writeFileSync(join(root, "app/sub/core.py"), 'def run_job(name):\n    return name.upper()\n\n\n__all__ = ["run_job"]\n');
  writeFileSync(join(root, "tools/out_of_scope.py"), '__all__ = ["x"]\nx = 1\n');
  writeFileSync(join(root, ".vibegraph/constraints.json"), JSON.stringify({ version: "1", constraints: RULES }, null, 2));
  writeFileSync(join(root, "CLAUDE.md"), MAINTAINER);
});
after(() => rmSync(base, { recursive: true, force: true }));

test("a context file lists every place in the rule's scope, in path order, and nothing outside it", () => {
  const r = runContextFile([root]);
  assert.equal(r.exitCode, 0, r.text);
  const line = r.text.split("\n").find((l) => l.includes("(c57,"));
  assert.ok(line, r.text);
  assert.match(line, /\(c57, 3 places\): `__all__` at app\/__init__\.py:1, app\/sub\/core\.py:5, app\/zeta\.py:5$/);
  assert.ok(!r.text.includes("tools/out_of_scope.py"), "a place outside the rule's scope is not listed");
  assert.ok(!r.text.includes("(c9,"), "a rule that names no code has no line");
  assert.ok(!r.text.includes("(c4,"), "a code word with no definition has no line");
});

test("--write keeps the maintainer's text and puts the block once; a re-run replaces it", () => {
  assert.equal(runContextFile([root, "--write"]).exitCode, 0);
  const once = readFileSync(join(root, "CLAUDE.md"), "utf-8");
  assert.ok(once.startsWith(MAINTAINER.trimEnd()), "the maintainer's text is untouched and first");
  assert.equal(once.split(RULES_BEGIN).length - 1, 1);
  assert.equal(runContextFile([root, "--write"]).exitCode, 0);
  assert.equal(readFileSync(join(root, "CLAUDE.md"), "utf-8"), once, "a re-run on unchanged code is byte-identical");
});

test("the hooks' form is unchanged: three places by default, the preferred file first", () => {
  const files = {
    "app/a.py": { nodes: [{ id: "module/__all__", type: "assignment", name: "__all__", line: 2 }] },
    "app/b.py": { nodes: [{ id: "module/__all__", type: "assignment", name: "__all__", line: 3 }] },
    "app/c.py": { nodes: [{ id: "module/__all__", type: "assignment", name: "__all__", line: 4 }] },
    "app/d.py": { nodes: [{ id: "module/__all__", type: "assignment", name: "__all__", line: 5 }] },
  };
  assert.equal(ruleAnchors([RULES[0]], files, { prefer: ["app/d.py"] }).get("c57"),
    "`__all__` at app/d.py:5, `__all__` at app/a.py:2, `__all__` at app/b.py:3");
  assert.equal(rulePlaces([RULES[0]], files, { max: Infinity }).get("c57").length, 4);
});

test("a branch named in prose is not code; the function written as a call still anchors", () => {
  const files = { "app/run.py": { nodes: [{ id: "module/main.fn", type: "function_def", name: "main", line: 7 }] } };
  const r = (id, text) => rule(id, { all: true }, text);
  const got = rulePlaces([
    r("b1", "Unreleased formats on `main` may be squashed."),
    r("b2", "Merged into `v5` branch first."),
    r("b3", "The entry is `main()`; keep its signature."),
    r("b4", "Call `run.main` once."),
  ], files);
  assert.equal(got.has("b1"), false, "a default-branch name is a branch");
  assert.equal(got.has("b2"), false);
  assert.deepEqual(got.get("b3"), [{ file: "app/run.py", line: 7, name: "main" }]);
  assert.equal(anchorNames({ text: "Merged into `v5` branch first." }).length, 0);
  assert.deepEqual(anchorNames({ text: "on `main`", check: { rule: "callers-only", target: "main" } }), ["main"], "check targets are kept");
});

test("pure helpers: a rule's head, and a block put into text with and without one", () => {
  assert.equal(ruleHead("Do this; then that."), "Do this");
  assert.equal(ruleHead("x".repeat(300)).length, 140);
  const block = `${RULES_BEGIN}\nnew\n${RULES_END}`;
  assert.equal(withBlock("a\n", block), `a\n\n${block}\n`);
  assert.equal(withBlock(`a\n\n${RULES_BEGIN}\nold\n${RULES_END}\nb\n`, block), `a\n\n${block}\nb\n`);
  assert.equal(contextFileBlock([RULES[1]], {}), null);
});
