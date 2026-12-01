// What a test runner runs that VibeGraph does not read (2026-10-23, from a
// field review: vitest picked up compiled tests under build/ while VibeGraph's
// discovery listed only src/). Per package, the runner's globs come from its
// config's literal lists or the runner's defaults; only the files the walk did
// not read (a skipped folder, a deferred file) are tested against them; a
// list the config computes is said, never guessed. The note sits in the
// coverage ledger, so it is shown wherever the ledger is.
//
//   npm run test:test-runners
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { walkSources } from "../src/server/source_walk.ts";
import { runnerGlobRegExp } from "../src/server/test_runners.ts";
import { ledgerInWords } from "../src/shared/coverage_ledger.ts";

let root, ledger;
before(() => {
  root = mkdtempSync(join(tmpdir(), "vg-runners-"));
  cpSync(join(import.meta.dirname, "fixtures", "coverage", "runners_demo"), root, { recursive: true });
  // dist/ is git-ignored in this repository, so the fixture cannot carry it
  mkdirSync(join(root, "apps", "site", "dist"));
  writeFileSync(join(root, "apps", "site", "dist", "math.test.js"), "require('vitest').test('x', () => {});\n");
  ledger = walkSources(root).ledger;
});
after(() => rmSync(root, { recursive: true, force: true }));
const of = (runner, pkg) => ledger.testRunners.find((r) => r.runner === runner && r.package === pkg);

test("the runners' own globs, read as picomatch reads them", () => {
  const v = runnerGlobRegExp("**/*.{test,spec}.?(c|m)[jt]s?(x)");
  for (const p of ["a.test.ts", "build/math.test.js", "x/y.spec.mjs", "c.test.tsx"]) assert.ok(v.test(p), p);
  for (const p of ["a.ts", "test.ts", "a.test.py"]) assert.ok(!v.test(p), p);
  const j = runnerGlobRegExp("**/?(*.)+(spec|test).?([mc])[jt]s?(x)");
  assert.ok(j.test("src/a.spec.js") && j.test("test.js") && !j.test("src/a.js"));
});

test("vitest's defaults reach build/ (and a deferred .js), not dist/", () => {
  const r = of("vitest", "apps/site");
  assert.equal(r.config, null, "its default globs");
  assert.deepEqual(r.outside.map((o) => [o.dir, o.files, o.examples]), [
    ["apps/site/build", 1, ["apps/site/build/math.test.js"]],
    ["apps/site", 1, ["apps/site/scripts/old.test.js"]],
  ]);
  assert.ok(!JSON.stringify(r).includes("dist/math.test.js"), "vitest excludes dist/ by default");
});

test("jest's literal testMatch and testPathIgnorePatterns are honoured", () => {
  const r = of("jest", "packages/api");
  assert.equal(r.config, "packages/api/jest.config.js");
  assert.deepEqual(r.outside.map((o) => [o.dir, o.files]), [["packages/api/build", 1]], "out/ is ignored by the config");
});

test("a test include is not a coverage include; a computed config is said, not guessed", () => {
  assert.equal(of("vitest", "packages/web"), undefined, "include is src/**: build/page.test.js is not run");
  const t = of("vitest", "packages/tool");
  assert.match(t.computed, /built at run time/);
  assert.deepEqual(t.outside, []);
});

test("the ledger says it, wherever the ledger is shown", () => {
  const text = ledgerInWords(ledger).join("\n");
  assert.match(text, /\*\*Test runners reach files VibeGraph does not read\*\*/);
  assert.match(text, /vitest in `apps\/site\/` \(its default globs\) runs 1 file under `apps\/site\/build\/`, a folder the walk skips \(`apps\/site\/build\/math\.test\.js`\)/);
  assert.match(text, /jest in `packages\/api\/` \(globs from `packages\/api\/jest\.config\.js`\) runs 1 file under `packages\/api\/build\/`/);
  assert.match(text, /vitest in `packages\/tool\/`.*the config is built at run time, so whether it reaches the skipped folders was not decided/);
});

test("a project with no runner says nothing", () => {
  const bare = mkdtempSync(join(tmpdir(), "vg-runners-bare-"));
  try {
    mkdirSync(join(bare, "build"));
    writeFileSync(join(bare, "build", "a.test.js"), "\n");
    writeFileSync(join(bare, "package.json"), JSON.stringify({ name: "bare" }));
    assert.equal(walkSources(bare).ledger.testRunners, undefined);
  } finally { rmSync(bare, { recursive: true, force: true }); }
});
