// Entry points: a public API is a public name another non-test file calls; a
// Python package's console scripts are programs; routing and counts tell a
// program, a test and a library function apart (2026-10-30,
// scripts/public_api.py, scripts/python_scripts.mjs, src/shared/entry_roles.ts;
// a field review's §3.1 and §3.11).
//
//   npm run test:entry-roles
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { readPythonScripts } from "../scripts/python_scripts.mjs";
import { entryRoles, entryCountLine, aboutTests } from "../src/shared/entry_roles.ts";
import { keywordTerms } from "../src/server/thread_keywords.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let tmp, env;
const put = (rel, text) => { mkdirSync(dirname(join(tmp, rel)), { recursive: true }); writeFileSync(join(tmp, rel), text); };
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-entries-"));
  put("pkg/__init__.py", "");
  put("pkg/lib.py", [
    '__all__ = ["listed", "used_by_cli"]',
    "def listed(x):\n    return x\n",
    "def unlisted(x):\n    return x\n",
    "def used_by_cli(x):\n    return x\n",
  ].join("\n\n"));
  put("pkg/util.py", "def _private(x):\n    return x\n\n\ndef tested_only(x):\n    return x\n");
  put("pkg/cli.py", "from pkg.lib import used_by_cli\n\n\ndef main():\n    return used_by_cli(1)\n");
  put("app.py", "from pkg.lib import listed, unlisted\nfrom pkg.util import _private\nfrom pkg.cli import main\n\n\ndef serve():\n    return listed(unlisted(_private(main())))\n");
  put("tests/test_util.py", "from pkg.util import tested_only\n\n\ndef test_it():\n    assert tested_only(1) == 1\n");
  put("pyproject.toml", '[project]\nname = "pkg"\n\n[project.scripts]\npkg-run = "pkg.cli:main"\n\n[tool.other]\nx = "y:z"\n');
  env = buildPolyglotEnvelope(tmp).envelope;
});
after(() => rmSync(tmp, { recursive: true, force: true }));
const entry = (id) => env.entryPoints.find((e) => e.id === id);

test("a public API entry is a public name, in __all__ when there is one, that a file other than a test calls", () => {
  assert.equal(entry("pkg/lib.py:listed")?.kind, "public_api");
  assert.equal(entry("pkg/lib.py:unlisted"), undefined, "not in __all__");
  assert.equal(entry("pkg/util.py:_private"), undefined, "a private name");
  assert.equal(entry("pkg/util.py:tested_only"), undefined, "only a test calls it");
});

test("a console script is a program: the function it names is a cli entry, over a public API row", () => {
  assert.deepEqual(readPythonScripts(tmp).map((s) => [s.name, s.target, s.manifest]), [["pkg-run", "pkg.cli:main", "pyproject.toml"]], "only the scripts sections");
  const e = entry("pkg/cli.py:main");
  assert.equal(e?.kind, "cli", JSON.stringify(e));
  assert.equal(e.framework, "console-script");
  assert.match(e.summary, /`pkg-run` runs pkg\.cli:main \(pyproject\.toml\)/);
  assert.equal(env.entryPoints.filter((x) => x.id === "pkg/cli.py:main").length, 1, "one row, not two");
});

test("roles: a program, a test, a library function, and one a program already walks", () => {
  const roles = entryRoles(env.entryPoints, env.threads);
  assert.equal(roles.get("pkg/cli.py:main"), "program");
  assert.equal(roles.get("tests/test_util.py:test_it"), "test");
  assert.equal(roles.get("pkg/lib.py:listed"), "library");
  assert.equal(roles.get("pkg/lib.py:used_by_cli"), "library-reached", "the console script's thread walks it");
  assert.match(entryCountLine(roles), /entry points: \d+ start a program, 1 are tests \(they feed "Tested by"\), \d+ are library functions \(1 of them a program already walks\)/);
});

test("routing leaves tests out unless the prompt is about tests", () => {
  assert.equal(aboutTests("change how the scheduler writes records"), false);
  for (const p of ["fix the failing test for the export", "update test_export_round_trips", "the fixtures are stale"]) assert.equal(aboutTests(p), true, p);
});

test("a keyword guess folds word endings the same way on both sides", () => {
  assert.deepEqual(keywordTerms("schedule scheduler scheduling scheduled libraries records"), ["schedul", "schedul", "schedul", "schedul", "library", "record"]);
  assert.deepEqual(keywordTerms("users orders"), ["user", "order"], "short words keep their ending");
});
