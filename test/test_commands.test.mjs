// `affected` says how to run each test it lists (2026-12-07). A caller that
// gates on the tests a change reaches needs a command per test, made from the
// project's own files, that it can run with no shell. Pinned per runner on
// test/fixtures/test_commands/: the command derived, and that it RUNS: run
// from the project root it exits 0, and non-zero once the code under test is
// broken. A test no rule covers carries `run: null` and the reason. The old
// fields and the exit codes stay as they were.
//
// pytest and vitest run only when present (pytest: `python3 -m pytest` works;
// vitest: VG_VITEST_MODULES names a node_modules holding it); each skip says
// so. cargo is never run here: the Rust case checks the command only.
//
//   npm run test:test-commands
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runAffected } from "../scripts/cli/affected.mjs";
import { commandWords } from "../src/server/test_commands.ts";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const FIX = join(import.meta.dirname, "fixtures", "test_commands");
const CLI = join(import.meta.dirname, "..", "scripts", "cli", "main.mjs");
const temps = [];
after(() => { for (const t of temps) rmSync(t, { recursive: true, force: true }); });

function copy(name, src = join(FIX, name)) {
  const root = mkdtempSync(join(tmpdir(), `vg-testcmd-${name}-`));
  temps.push(root);
  cpSync(src, root, { recursive: true });
  return root;
}
const byId = (r) => Object.fromEntries(r.tests.map((t) => [t.entryPointId, t]));
// This file runs under `node --test`, which marks its children with
// NODE_TEST_CONTEXT; a nested `node --test` that inherits it reports to this
// runner and exits 0 whatever its tests did. A caller outside a test runner
// has no such variable.
const childEnv = { ...process.env };
delete childEnv.NODE_TEST_CONTEXT;
const exec = (root, c) => spawnSync(c.argv[0], c.argv.slice(1), { cwd: join(root, c.cwd), env: childEnv, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 });
function breakCode(root, file) {
  const p = join(root, file);
  const before = readFileSync(p, "utf-8");
  const after = before.replace(/return a [+-] b/g, "return -1"); // every function under test, in either language
  assert.notEqual(after, before, `nothing to break in ${file}`);
  writeFileSync(p, after);
}
/** Every listed command passes, then every one fails once the code is broken. */
function passThenFail(root, r, codeFile) {
  assert.ok(r.commands.length, "no command to run");
  for (const c of r.commands) { const out = exec(root, c); assert.equal(out.status, 0, `${c.argv.join(" ")} failed:\n${out.stdout}\n${out.stderr}`); }
  breakCode(root, codeFile);
  for (const c of r.commands) { const out = exec(root, c); assert.notEqual(out.status, 0, `${c.argv.join(" ")} still passed with the code broken`); }
}
const pytestHere = spawnSync("python3", ["-m", "pytest", "--version"], { encoding: "utf-8" }).status === 0;
const vitestModules = process.env.VG_VITEST_MODULES && existsSync(join(process.env.VG_VITEST_MODULES, "vitest")) ? process.env.VG_VITEST_MODULES : null;

test("node: a script naming the file, a glob script, node --test with no script; a .ts file node cannot run plain is null", () => {
  const root = copy("node_demo");
  const r = runAffected({ root, files: [join(root, "calc.mjs")] });
  const t = byId(r);
  assert.deepEqual(t["test/calc.test.mjs:module"].run, { argv: ["npm", "run", "test:calc"], cwd: ".", from: 'package.json script "test:calc"' });
  assert.deepEqual(t["more/twice.test.mjs:module"].run.argv, ["npm", "run", "test:more"]);
  assert.deepEqual(t["test/sub.test.mjs:module"].run.argv, ["node", "--test", "test/sub.test.mjs"], "lint names it, but lint is not a test script");
  assert.equal(t["test/typed.test.ts:module"].run, null);
  assert.match(t["test/typed.test.ts:module"].runReason, /TypeScript file only with flags/);
  assert.ok(!r.commands.some((c) => c.argv.join(" ") === "npm test" || c.argv.join(" ") === "npm run test"), "never the whole suite");
  passThenFail(root, r, "calc.mjs");
});

test("node: one command covering several tests appears once; the lockfile names the package manager", () => {
  const root = copy("node_demo");
  writeFileSync(join(root, "package.json"), readFileSync(join(root, "package.json"), "utf-8").replace('"node --test more/*.test.mjs"', '"node --test more/*.test.mjs test/calc.test.mjs"').replace('"test:calc": "node --test test/calc.test.mjs",', ""));
  writeFileSync(join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  const r = runAffected({ root, files: [join(root, "calc.mjs")] });
  const more = r.commands.find((c) => c.argv.join(" ") === "pnpm run test:more");
  assert.ok(more, JSON.stringify(r.commands));
  assert.deepEqual(more.tests, ["more/twice.test.mjs:module", "test/calc.test.mjs:module"]);
  assert.equal(r.commands.filter((c) => c.argv.join(" ") === "pnpm run test:more").length, 1);
});

test("unittest down to Class.method; a module-level test function is null without pytest", () => {
  const root = copy("py_unittest");
  const r = runAffected({ root, files: [join(root, "calc.py")] });
  const t = byId(r);
  assert.deepEqual(t["test_calc.py:test_add"].run, { argv: ["python3", "-m", "unittest", "test_calc.TestCalc.test_add"], cwd: ".", from: "unittest (the project shows no sign of pytest)" });
  assert.equal(t["test_calc.py:test_loose"].run, null);
  assert.match(t["test_calc.py:test_loose"].runReason, /module-level test function is run by pytest/);
  passThenFail(root, r, "calc.py");
});

test("pytest down to the function, from the project's config", { skip: pytestHere ? false : "pytest is not installed for python3 here: commands checked, not run" }, () => {
  const root = copy("py_pytest");
  const r = runAffected({ root, files: [join(root, "calc.py")] });
  const t = byId(r);
  assert.deepEqual(t["tests/test_calc.py:test_add"].run.argv, ["python3", "-m", "pytest", "tests/test_calc.py::test_add"]);
  assert.deepEqual(t["tests/test_calc.py:test_zero"].run.argv, ["python3", "-m", "pytest", "tests/test_calc.py::TestMore::test_zero"]);
  assert.equal(t["tests/test_calc.py:test_add"].run.from, "pytest (pyproject.toml)");
  passThenFail(root, r, "calc.py");
});

test("pytest commands are derived without pytest installed", () => {
  const root = copy("py_pytest");
  const r = runAffected({ root, files: [join(root, "calc.py")] });
  assert.deepEqual(r.commands.map((c) => c.argv.at(-1)).sort(), ["tests/test_calc.py::TestMore::test_zero", "tests/test_calc.py::test_add"]);
});

test("vitest: the config's include list decides; a file it does not take is null", () => {
  const root = copy("vitest_demo");
  const r = runAffected({ root, files: [join(root, "src/sum.ts")] });
  const t = byId(r);
  assert.deepEqual(t["src/sum.spec.ts:module"].run, { argv: ["npx", "--no", "vitest", "run", "src/sum.spec.ts"], cwd: ".", from: "vitest (vitest.config.ts)" });
  assert.equal(t["src/sum.test.ts:module"].run, null);
  assert.match(t["src/sum.test.ts:module"].runReason, /globs in vitest\.config\.ts do not take this file/);
});

test("vitest commands run", { skip: vitestModules ? false : "VG_VITEST_MODULES names no node_modules with vitest: commands checked, not run" }, () => {
  const root = copy("vitest_demo");
  symlinkSync(vitestModules, join(root, "node_modules"));
  const r = runAffected({ root, files: [join(root, "src/sum.ts")] });
  passThenFail(root, r, "src/sum.ts");
});

test("jest with a config built at run time: null, and the reason says so", () => {
  const root = copy("jest_computed");
  const r = runAffected({ root, files: [join(root, "src/lib.ts")] });
  const t = byId(r)["src/lib.test.ts:module"];
  assert.equal(t.run, null);
  assert.match(t.runReason, /jest's config \(jest\.config\.js\): the config is built at run time/);
  assert.deepEqual(r.commands, []);
});

test("cargo: an integration test runs as --test <target> with the name as the filter (checked, not run)", () => {
  const root = copy("router_demo", join(import.meta.dirname, "fixtures", "rust", "router_demo"));
  const r = runAffected({ root, files: [join(root, "src/router.rs")] });
  const t = byId(r)["tests/router_test.rs:routes_to_named_sink"];
  assert.deepEqual(t.run.argv, ["cargo", "test", "--test", "router_test", "routes_to_named_sink"]);
  assert.equal(t.run.cwd, ".");
});

test("the old fields stay, the new ones are added, and the exit codes do not move", () => {
  const root = copy("node_demo");
  const out = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", CLI, "affected", root, join(root, "calc.mjs"), "--json"], { encoding: "utf-8" });
  assert.equal(out.status, 0, out.stderr);
  const r = JSON.parse(out.stdout);
  assert.deepEqual(Object.keys(r), ["changed", "tests", "threads", "untested", "notParsed", "notes", "commands"]);
  for (const t of r.tests) {
    assert.deepEqual(Object.keys(t).slice(0, 3), ["entryPointId", "file", "via"]);
    assert.ok("run" in t && (t.run !== null || typeof t.runReason === "string"));
  }
  const text = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", CLI, "affected", root, join(root, "calc.mjs")], { encoding: "utf-8" });
  assert.equal(text.status, 0);
  assert.match(text.stdout, /run: npm run test:calc/);
  assert.match(text.stdout, /no command: no package\.json script names this file/);
  assert.match(text.stdout, /Commands to run them \(3, each once\):/);
  const bad = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", CLI, "affected", root], { encoding: "utf-8" });
  assert.equal(bad.status, 2);
});

test("a script's words: quotes off, an env assignment is not a path", () => {
  assert.deepEqual(commandWords(`VG_X="a b" node --test 'more/*.test.mjs' && echo ok`), ["VG_X=a b", "node", "--test", "more/*.test.mjs", "&&", "echo", "ok"]);
});
