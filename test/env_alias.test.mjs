// Configuration read through an alias or a helper (2026-11-04, a field review:
// a deploy job written `const env = process.env; const need = (name) =>
// env[name]` was the only consumer of nine settings and reported none, and an
// empty line read as "this file reads no configuration").
//
//   npm run test:env-alias
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildFromSource as buildJsts } from "../scripts/frontends/jsts/builder.mjs";
import { buildEnvSurface, configuredByFor, formatConfiguredBy } from "../src/shared/env_surface.ts";
import { coverageFor, formatCoverage } from "../src/server/coverage.ts";
import { computeReachability } from "../src/server/reachability.ts";

const reads = (ir) => (ir.envReads ?? []).map((r) => `${r.name}:${r.form}${r.via ? `:${r.via}` : ""}`);

const ALIASED = [
  "const env = process.env;",
  "const need = (name) => { const v = env[name]; if (!v) process.exit(2); return v; };",
  "const dir = need(\"ALIASED_STORE_DIR\");",
  "const key = env.ALIASED_API_KEY || \"default\";",
  "const { ALIASED_REGION } = env;",
  "const which = process.argv[2];",
  "const picked = env[which];",
  "const also = need(which);",
].join("\n");

test("JS/TS: an alias of process.env, a helper's literal argument, and every computed read said", async () => {
  const { ir: direct } = await buildJsts("const dir = process.env.DIRECT_STORE_DIR;\nconst key = process.env.DIRECT_API_KEY;\n", "direct", "ts");
  assert.deepEqual(reads(direct), ["DIRECT_STORE_DIR:member", "DIRECT_API_KEY:member"]);
  const { ir } = await buildJsts(ALIASED, "aliased", "ts");
  assert.deepEqual(reads(ir), ["ALIASED_STORE_DIR:call:helper", "ALIASED_API_KEY:member:alias", "ALIASED_REGION:destructure:alias"]);
  assert.deepEqual(ir.envComputed, [{ line: 7, form: "index", via: "alias" }, { line: 8, form: "call", via: "helper", helper: "need" }],
    "the helper's own env[name] is answered by its callers; the two run-time names are said");
  assert.equal(ir.envReads.find((r) => r.name === "ALIASED_API_KEY").fallback, "value", "what an unset value does is read through the alias too");
});

test("JS/TS: a name that does not stay the environment is not read as one", async () => {
  const { ir: shadow } = await buildJsts([
    "const env = process.env;",
    "export default { fetch(request, env) { return env.WORKER_BINDING; } };",
    "function inner() { const env = { LOCAL_ONLY: 1 }; return env.LOCAL_ONLY; }",
    "export const top = env.MODULE_LEVEL;",
  ].join("\n"), "shadow", "ts");
  assert.deepEqual(reads(shadow), ["MODULE_LEVEL:member:alias"], "a parameter or a local of the same name in a nearer function shadows the alias");
  const { ir: rebound } = await buildJsts("let env = process.env;\nenv = loadConfig();\nexport const t = env.REBOUND;\n", "rebound", "ts");
  assert.equal(rebound.envReads, undefined, "a reassigned name no longer says which object it holds");
  const { ir: none } = await buildJsts("const x = 1;\n", "none", "ts");
  assert.equal(none.envComputed, undefined, "a file that reads nothing carries no new field");
});

test("Python: an alias of os.environ, a helper, a renamed getenv, the computed reads; a shadowing parameter is not the environment", () => {
  const dir = mkdtempSync(join(tmpdir(), "vg-env-alias-"));
  try {
    const f = join(dir, "job.py");
    writeFileSync(f, [
      "import os", "from os import getenv as ge", "", "env = os.environ", "", "",
      "def need(name):", "    value = env.get(name)", "    if not value:", "        raise SystemExit(2)", "    return value", "", "",
      "STORE = need('PY_STORE_DIR')", "KEY = env['PY_API_KEY']", "REGION = env.get('PY_REGION', 'eu')", "HOST = ge('PY_HOST', '0.0.0.0')",
      "which = os.environ.get('PY_WHICH', 'X')", "picked = env[which]", "also = need(which)", "", "",
      "def handler(env):", "    return env.get('NOT_THE_ENVIRONMENT')", "",
    ].join("\n"));
    const r = spawnSync("python3", ["scripts/parse_cst.py", f], { encoding: "utf-8", env: { ...process.env, PYTHONPATH: ".pydeps" } });
    assert.equal(r.status, 0, r.stderr);
    const ir = JSON.parse(r.stdout);
    assert.deepEqual(reads(ir), ["PY_STORE_DIR:call:helper", "PY_API_KEY:index:alias", "PY_REGION:call:alias", "PY_HOST:call", "PY_WHICH:call"]);
    assert.deepEqual(ir.envComputed, [{ line: 19, form: "index", via: "alias" }, { line: 20, form: "call", via: "helper", helper: "need" }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the contract and coverage say how many reads were not resolved, never an empty 'no configuration'", async () => {
  const { ir } = await buildJsts(ALIASED, "aliased", "ts");
  const { ir: onlyComputed } = await buildJsts("const name = process.argv[2];\nexport const value = process.env[name.toUpperCase()];\n", "dyn", "ts");
  const env = {
    files: { "src/aliased.ts": { ...ir, language: "jsts" }, "src/dyn.ts": { ...onlyComputed, language: "jsts" } },
    threads: [
      { entryPointId: "src/aliased.ts:module", nodes: [{ kind: "seed", file: "src/aliased.ts", irNodeId: "module" }], filesReached: ["src/aliased.ts"] },
      { entryPointId: "src/dyn.ts:module", nodes: [{ kind: "seed", file: "src/dyn.ts", irNodeId: "module" }], filesReached: ["src/dyn.ts"] },
    ],
    entryPoints: [],
  };
  const s = buildEnvSurface(env, []);
  assert.ok(formatConfiguredBy(configuredByFor(s, "src/aliased.ts:module")).startsWith(
    "Configured by: `ALIASED_API_KEY`, `ALIASED_REGION`, `ALIASED_STORE_DIR`, and 2 reads whose name is computed at run time (not resolved)."));
  assert.equal(formatConfiguredBy(configuredByFor(s, "src/dyn.ts:module")),
    "Configured by: no variable by a name the IR can read, and 1 read whose name is computed at run time (not resolved).");
  const text = formatCoverage(coverageFor(["src/aliased.ts", "src/dyn.ts"], { env, reach: computeReachability(env), surface: s, exported: null, readFile: () => null }));
  assert.match(text, /reads env: ALIASED_API_KEY, ALIASED_REGION, ALIASED_STORE_DIR; \+ 2 reads by a name computed at run time, not resolved \(lines 7, 8\)/);
  assert.match(text, /src\/dyn\.ts[\s\S]*reads env: 1 read by a name computed at run time, not resolved \(line 2\)/);
});
