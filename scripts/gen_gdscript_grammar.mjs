#!/usr/bin/env node
// THE GDSCRIPT GRAMMAR, BUILT (2026-12-29, gen_sql_grammar.mjs's recipe).
// tree-sitter-gdscript ships native prebuilds and no WASM, so it is fetched
// pinned (`npm pack` runs no scripts for a registry spec), checked against the
// registry's integrity, built from its own parser.c + scanner.c with a pinned
// CLI, and recorded in grammars/tree-sitter-gdscript.json. test:gdscript-ir
// pins the committed WASM to that record.
//
// usage: node scripts/gen_gdscript_grammar.mjs

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE = "tree-sitter-gdscript";
const VERSION = "6.1.0";
const INTEGRITY = "sha512-Uy5+GWLkec2JaS1mamiJYsC9j/JoW2FxFq4bnji95gyTtMTsqO6+RSVIaBTU/vRGSNEi3PVDZzyV0j3B4RdntA==";
const CLI = "tree-sitter-cli@0.26.13";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GRAMMARS = join(ROOT, "scripts", "frontends", "grammars");
const OUT = join(GRAMMARS, "tree-sitter-gdscript.wasm");

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} exited ${r.status}`);
  return r.stdout;
}

const tmp = mkdtempSync(join(tmpdir(), "vg-gdscript-grammar-"));
try {
  const [packed] = JSON.parse(run("npm", ["pack", `${PACKAGE}@${VERSION}`, "--pack-destination", tmp, "--json"], tmp));
  const tgz = join(tmp, packed.filename);
  const got = `sha512-${createHash("sha512").update(readFileSync(tgz)).digest("base64")}`;
  if (got !== INTEGRITY) throw new Error(`${PACKAGE}@${VERSION}: integrity ${got}, expected ${INTEGRITY}`);
  run("tar", ["xzf", tgz], tmp);
  run("npx", ["--yes", CLI, "build", "--wasm", "-o", OUT, join(tmp, "package")], tmp);
  const sha256 = createHash("sha256").update(readFileSync(OUT)).digest("hex");
  const record = { grammar: PACKAGE, version: VERSION, integrity: INTEGRITY, license: "MIT", cli: CLI, sha256, bytes: statSync(OUT).size };
  writeFileSync(join(GRAMMARS, "tree-sitter-gdscript.json"), `${JSON.stringify(record, null, 2)}\n`);
  console.log(`built ${OUT} (${record.bytes} bytes, sha256 ${sha256})`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
