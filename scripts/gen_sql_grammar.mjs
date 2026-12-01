#!/usr/bin/env node
// THE SQL GRAMMAR, BUILT (2026-11-01, M-SQL). The other four grammars came
// from their npm packages' prebuilt WASM. @derekstride/tree-sitter-sql ships
// none, and its install script regenerates the parser and compiles a native
// binding with node-gyp, so it is not a devDependency: every `npm install`
// would need a C++ toolchain for a file this script makes once.
//
// What it does: fetch the pinned tarball (`npm pack` runs no scripts for a
// registry spec), check it against the registry's integrity, build the WASM
// from the tarball's own parser.c with a pinned tree-sitter CLI (the 0.26
// line, the one web-tree-sitter is on; the CLI fetches the WASI SDK itself),
// and record what it built in grammars/tree-sitter-sql.json. test:sql-read
// pins the committed WASM to that record.
//
// usage: node scripts/gen_sql_grammar.mjs

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE = "@derekstride/tree-sitter-sql";
const VERSION = "0.3.11";
const INTEGRITY = "sha512-YRtTXVWK4n7/3BUGchhGcW/IF1u2ldR2fd0t3Uw7ymbGXcRfiG3v1T6N43jQKXz2LwN+Nx+Ab96T0HtusBVH9g==";
const CLI = "tree-sitter-cli@0.26.13";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GRAMMARS = join(ROOT, "scripts", "frontends", "grammars");
const OUT = join(GRAMMARS, "tree-sitter-sql.wasm");

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} exited ${r.status}`);
  return r.stdout;
}

const tmp = mkdtempSync(join(tmpdir(), "vg-sql-grammar-"));
try {
  const [packed] = JSON.parse(run("npm", ["pack", `${PACKAGE}@${VERSION}`, "--pack-destination", tmp, "--json"], tmp));
  const tgz = join(tmp, packed.filename);
  const got = `sha512-${createHash("sha512").update(readFileSync(tgz)).digest("base64")}`;
  if (got !== INTEGRITY) throw new Error(`${PACKAGE}@${VERSION}: integrity ${got}, expected ${INTEGRITY}`);
  run("tar", ["xzf", tgz], tmp);
  run("npx", ["--yes", CLI, "build", "--wasm", "-o", OUT, join(tmp, "package")], tmp);
  const sha256 = createHash("sha256").update(readFileSync(OUT)).digest("hex");
  const record = { grammar: PACKAGE, version: VERSION, integrity: INTEGRITY, license: "MIT", cli: CLI, sha256, bytes: statSync(OUT).size };
  writeFileSync(join(GRAMMARS, "tree-sitter-sql.json"), `${JSON.stringify(record, null, 2)}\n`);
  console.log(`built ${OUT} (${record.bytes} bytes, sha256 ${sha256})`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
