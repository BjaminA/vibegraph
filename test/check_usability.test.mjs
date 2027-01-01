// Check usability (2026-11-20, bench h017: 17 of 19 translated checks were
// wrong or partial, most for reasons the tool could have said). Four fixes:
//   - `node:fs` and `fs` are one module to import-only, either way round;
//   - a module path in `symbols` is refused (it matched nothing and passed);
//   - a dry run whose offenders are all test files says so, and names allowTests;
//   - the menu says where co-changes can answer, and shows layer's optional fields.
//
//   npm run test:check-usability
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), "vg-usability-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const proj = join(tmp, "p");
const put = (rel, text) => { mkdirSync(join(proj, rel, ".."), { recursive: true }); writeFileSync(join(proj, rel), text); };
put("package.json", '{"name":"p","type":"module"}\n');
put("src/store.ts", "import { readFileSync } from 'node:fs'\nexport const load = (p: string) => readFileSync(p, 'utf-8')\n");
put("src/app.ts", "import { load } from './store'\nexport const run = () => load('x')\n");
put("src/store.test.ts", "import { readFileSync } from 'node:fs'\nimport { load } from './store'\nexport const t = () => [load('x'), readFileSync('y', 'utf-8')]\n");

const cli = (...args) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "scripts/cli/main.mjs"), ...args],
  { cwd: ROOT, encoding: "utf-8", env: { ...process.env, VG_CACHE_DIR: join(tmp, "cache") } });
const dry = (check) => cli("constraints", "add", proj, "--as", "agent", "--dry-run", "--kind", "invariant",
  "--text", "only the store reads files with fs", "--all", "--check", JSON.stringify(check));

test("import-only: `node:fs` and `fs` name one module, whichever the rule spells", () => {
  for (const tool of ["node:fs", "fs"]) {
    const r = dry({ rule: "import-only", tool, files: ["src/store.ts"], allowTests: true });
    assert.match(r.stdout, /PASS — /, `${tool}: ${r.stdout}${r.stderr}`);
    assert.doesNotMatch(r.stdout, /no file in the IR imports/);
  }
});

test("a dry run whose offenders are all test files says so and names allowTests; the verdict stays VIOLATED", () => {
  const r = dry({ rule: "import-only", tool: "node:fs", files: ["src/store.ts"] });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /VIOLATED — [\s\S]*offender: src\/store\.test\.ts[\s\S]*every offender is a test file[\s\S]*"allowTests": true/);
});

test("a module path in `symbols` is refused, not passed on nothing", () => {
  const r = dry({ rule: "import-only", tool: "node", files: [], symbols: ["node.fs"] });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /refused: check must be one of/);
  assert.doesNotMatch(r.stdout, /PASS/);
});

test("the menu says where co-changes answers, shows layer's optional fields, and what symbols are", () => {
  const out = cli("constraints", "kinds").stdout;
  assert.match(out, /co-changes[\s\S]*unverifiable on the code alone/);
  assert.match(out, /"rule":"layer"[^\n]*"allowTests\?":true/);
  assert.match(out, /a name imported from it, never a module path/);
});

// 2026-11-20 (found on a field project, h022): a FALSE PASS in a blocking verb.
// import-only on a TypeScript project module read "no file imports it at all"
// and called the rule satisfied, while a route and two tests imported it: the
// per-file tool list it read has no entry for a project module imported by a
// relative path or an alias. It now reads the import graph too.
test("import-only on a TypeScript project module sees its importers (it passed on nothing)", () => {
  const r = cli("constraints", "add", proj, "--as", "agent", "--dry-run", "--kind", "invariant",
    "--text", "only src/other.ts may import the store module src/store.ts", "--all",
    "--check", JSON.stringify({ rule: "import-only", tool: "src/store.ts", files: ["src/other.ts"], allowTests: true }));
  assert.doesNotMatch(r.stdout, /no file imports it at all/, r.stdout);
  assert.match(r.stdout, /VIOLATED — [\s\S]*offender: src\/app\.ts/, r.stdout + r.stderr);
});
