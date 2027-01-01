// NEXT-ACTIONS §2 (project-env awareness) — check_project_deps.py.
//
//   1. A declared third-party import that is NOT importable from .pydeps
//      is reported, with the declaring files.
//   2. stdlib imports, project-local modules (both `import local` and
//      `from local import x`), and relative imports are never reported.
//   3. Installed third-party deps (libcst lives in .pydeps by contract)
//      are never reported.
//   4. Contract: garbage stdin still exits 0 with {"missing": []}.
//
// The IR input is built live via parse_cst.py --batch on a synthetic
// two-file project, so the test exercises the real import-node shapes.
//
// Run: npm run test:check-deps

import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";

const __filename = fileURLToPath(import.meta.url);
const ROOT = dirname(dirname(__filename));
const PARSE = join(ROOT, "scripts", "parse_cst.py");
const CHECK = join(ROOT, "scripts", "check_project_deps.py");
const PYDEPS = join(ROOT, ".pydeps");
const ENV = { ...process.env, PYTHONPATH: PYDEPS };

const APP_PY = `\
import os
import json
import libcst
import totally_absent_pkg_zz
from another_absent_pkg_zz.sub import thing
from helpers import helper
from . import sibling

def main():
    helper()
`;

const HELPERS_PY = `\
import totally_absent_pkg_zz

def helper():
    return 1
`;

function parseProject(files) {
  const dir = mkdtempSync(join(tmpdir(), "vg-deps-"));
  try {
    const abs = {};
    for (const [rel, src] of Object.entries(files)) {
      const p = join(dir, rel);
      writeFileSync(p, src);
      abs[rel] = p;
    }
    // --batch reads newline-delimited `<path>\t<modulePath>` pairs.
    const r = spawnSync("python3", [PARSE, "--batch"], {
      env: ENV,
      encoding: "utf-8",
      cwd: ROOT,
      input: Object.entries(abs)
        .map(([rel, p]) => `${p}\t${rel.replace(/\.py$/, "")}`)
        .join("\n") + "\n",
    });
    assert.equal(r.status, 0, `parse failed: ${r.stderr}`);
    const parsed = JSON.parse(r.stdout);
    // Re-key from absolute temp paths back to project-relative, matching
    // what the server's relativeProjectFiles() hands the check script.
    const rel = {};
    for (const [relName, absPath] of Object.entries(abs)) {
      rel[relName] = parsed.files[absPath];
      assert.ok(rel[relName], `no IR for ${relName}`);
    }
    return rel;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function check(files) {
  const r = spawnSync("python3", [CHECK], {
    env: ENV,
    encoding: "utf-8",
    cwd: ROOT,
    input: JSON.stringify({ files }),
  });
  assert.equal(r.status, 0, `check failed: ${r.stderr}`);
  return JSON.parse(r.stdout).missing;
}

test("missing third-party imports are reported with their declaring files", () => {
  const files = parseProject({ "app.py": APP_PY, "helpers.py": HELPERS_PY });
  const missing = check(files);
  const byModule = Object.fromEntries(missing.map((m) => [m.module, m]));

  assert.ok(byModule.totally_absent_pkg_zz, "plain `import x` of an absent package not flagged");
  assert.deepEqual(
    byModule.totally_absent_pkg_zz.files.sort(),
    ["app.py", "helpers.py"],
    "declaring files should be aggregated across the project",
  );
  assert.ok(byModule.another_absent_pkg_zz, "`from x.sub import y` of an absent package not flagged");
});

test("stdlib, local modules, relative imports, and installed deps are never reported", () => {
  const files = parseProject({ "app.py": APP_PY, "helpers.py": HELPERS_PY });
  const missing = check(files).map((m) => m.module);

  assert.ok(!missing.includes("os"), "stdlib `os` flagged");
  assert.ok(!missing.includes("json"), "stdlib `json` flagged");
  assert.ok(!missing.includes("helpers"), "project-local `helpers` flagged");
  assert.ok(!missing.includes("libcst"), "installed (.pydeps) `libcst` flagged");
  // The relative `from . import sibling` has an empty module field — it
  // must not synthesize any probe at all.
  assert.equal(missing.filter((m) => m === "").length, 0);
});

test("contract: garbage stdin still exits 0 with an empty missing list", () => {
  const r = spawnSync("python3", [CHECK], {
    env: ENV,
    encoding: "utf-8",
    cwd: ROOT,
    input: "not json at all {",
  });
  assert.equal(r.status, 0, "must never fail the parse pipeline");
  assert.deepEqual(JSON.parse(r.stdout), { missing: [] });
});

// 2026-12-21 — the check reads the LINKER's answer. On a field project whose
// scripts in tools/ import each other by bare name, 46 of 47 "missing
// packages" were its own scripts, and the suggested pip command named
// strangers' PyPI packages. The fixture goes through the server's own
// pipeline (parse + link), so the import nodes carry the real stamps.
const SIBLINGS = join(ROOT, "test", "fixtures", "deps", "sibling_demo");

function checkLinked(withRoot) {
  const env = buildPolyglotEnvelope(SIBLINGS, { skipSystem: true }).envelope;
  const py = Object.fromEntries(Object.entries(env.files).filter(([f]) => f.endsWith(".py")));
  const r = spawnSync("python3", [CHECK], {
    env: ENV, encoding: "utf-8", cwd: ROOT,
    input: JSON.stringify(withRoot ? { files: py, root: SIBLINGS } : { files: py }),
  });
  assert.equal(r.status, 0, `check failed: ${r.stderr}`);
  return Object.fromEntries(JSON.parse(r.stdout).missing.map((m) => [m.module, m]));
}

test("a script's sibling the linker resolved is the project's own, never a missing package", () => {
  const missing = checkLinked(true);
  assert.equal(missing.archive, undefined, "tools/archive.py, imported by bare name from tools/harvest.py, was reported as a package");
  assert.deepEqual(Object.keys(missing).sort(), ["absent_pkg_zz", "declared_pkg_zz", "nested_pkg_zz"]);
});

test("a missing package says which manifest names it, from the importer's folder up to the root", () => {
  const missing = checkLinked(true);
  assert.equal(missing.declared_pkg_zz.declaredIn, "requirements.txt", "Declared-Pkg_zz in the root requirements, normalised");
  assert.equal(missing.nested_pkg_zz.declaredIn, "services/api/pyproject.toml", "nested-pkg.zz in the service's own pyproject");
  assert.equal(missing.absent_pkg_zz.declaredIn, undefined, "no manifest names it, so nothing is claimed");
  // without a root nothing is looked up, and nothing is claimed
  assert.equal(checkLinked(false).declared_pkg_zz.declaredIn, undefined);
});

test("an import name spelled differently from its package is matched through the table", () => {
  const r = spawnSync("python3", ["-c",
    "import json, sys; sys.path.insert(0, 'scripts'); import check_project_deps as c;" +
    `print(json.dumps(c._Declared(${JSON.stringify(SIBLINGS)}).find('PIL', ['tools/harvest.py'])))`,
  ], { env: ENV, encoding: "utf-8", cwd: ROOT });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout), "requirements.txt", "PIL is the Pillow package");
});
