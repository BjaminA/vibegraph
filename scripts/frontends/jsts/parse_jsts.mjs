#!/usr/bin/env node
// M-LANG3 (PLAN-M-LANG.md) — the JS/TS language frontend CLI. Emits
// VibeGraph IR 2.0 speaking parse_cst.py's exact contract:
//
//   single:  node parse_jsts.mjs <file> [--module-path <id>]  → IR on stdout
//   batch:   node parse_jsts.mjs --batch                       → stdin
//            "path\tmoduleId" lines → {files, errors} on stdout
//
// The builder (construct mapping, ID grammar, honesty rules, byte
// spans) lives in builder.mjs — shared with rewrite_jsts.mjs
// (M-LANG5b) so the rewriter resolves the SAME structural IDs the
// parser mints. Mapping decisions + named limits:
//
//   import … from "x" / const y = require("x") → import_from
//   function f / const f = () => {} / method   → function_def (isAsync REAL)
//   class C extends B                          → class_def
//   const x = expr                             → assignment (template → fstring)
//   statement-level call / await call          → call (dotted funcName)
//   if/else (else-if nests) / switch flattened → if_stmt
//   for / for-of / while / do                  → for_loop / while_loop
//   try/catch/finally                          → python v1.5 sibling shape
//   return / throw                             → return_stmt / raise_stmt
//   inline callback bodies flatten into the enclosing scope (NAMED
//   LIMIT); dynamic import() keeps funcName "import"; ERROR regions
//   drop + recover (same floor as bash).

import { createInterface } from "node:readline";
import { parseFile } from "./builder.mjs";
import { stampAliases } from "./alias_stamp.mjs";

/** M-CMD.1 — what an incomplete parse stamps onto its own IR. */
export function degradedNote(dropped) {
  return {
    dropped,
    note: `the parser could not read ${dropped} construct(s) in this file and dropped them: `
      + "this IR is INCOMPLETE, and anything absent from it may still exist in the source",
  };
}

async function runBatch() {
  const files = {};
  const errors = {};
  const rl = createInterface({ input: process.stdin, terminal: false });
  const jobs = [];
  for await (const line of rl) {
    const t = line.trim();
    if (!t) continue;
    const [p, moduleId] = t.split("\t");
    jobs.push([p, moduleId]);
  }
  for (const [p, moduleId] of jobs) {
    try {
      const { ir, dropped } = await parseFile(p, moduleId);
      // M-CMD.1 — the PARSER reads the manifest (M-RUST's ruling): a linker
      // runs in the server's directory and cannot find the analysed project's
      // tsconfig, while the parser is handed each file's path.
      stampAliases(ir, p);
      // M-CMD.1 — the damage rides WITH the IR, not only in the batch's error
      // map. A consumer that opens one file's IR (a worker, a contract, the
      // knowledge export) could not otherwise tell an incomplete parse from a
      // complete one: the IR looked whole and the count lived somewhere else.
      // That is the .tsx disaster's other half — the grammar was fixed, the
      // silence was not (reviews/ir-fidelity/REVIEW.md, field review B11).
      if (dropped > 0) ir.degraded = degradedNote(dropped);
      files[p] = ir;
      if (dropped > 0) errors[p] = `dropped ${dropped} unparseable construct(s)`;
    } catch (e) {
      errors[p] = String(e?.message ?? e);
    }
  }
  process.stdout.write(JSON.stringify({ files, errors }));
}

const argv = process.argv.slice(2);
if (argv[0] === "--batch") {
  await runBatch();
} else {
  const file = argv.find((a) => !a.startsWith("--"));
  if (!file) {
    process.stderr.write("usage: parse_jsts.mjs <file> [--module-path <id>] | --batch\n");
    process.exit(2);
  }
  const mpIdx = argv.indexOf("--module-path");
  const moduleId = mpIdx !== -1 ? argv[mpIdx + 1] : undefined;
  try {
    const { ir, dropped } = await parseFile(file, moduleId);
    stampAliases(ir, file);
    if (dropped > 0) ir.degraded = degradedNote(dropped);
    if (dropped > 0) process.stderr.write(`parse_jsts: dropped ${dropped} unparseable construct(s) in ${file}\n`);
    process.stdout.write(JSON.stringify(ir, null, 2));
  } catch (e) {
    process.stderr.write(`parse_jsts: ${e?.message ?? e}\n`);
    process.exit(1);
  }
}
