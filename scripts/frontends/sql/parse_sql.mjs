#!/usr/bin/env node
// M-SQL.2 — the SQL frontend: `.sql` files to IR 2.0, through the one reader
// (read_sql.mjs) and the builder (builder.mjs). It speaks parse_cst.py's CLI
// contract: `<file> [--module-path <id>]` prints one IR; `--batch` reads
// `path\tmoduleId` lines on stdin and prints {files, errors}.
//
// A file over MAX_BYTES (a data dump) is listed, not parsed: its IR is empty
// and says why, so nothing reads its silence as "no statements".

import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { loadSqlParser } from "./read_sql.mjs";
import { maskSql } from "./mask.mjs";
import { SqlGraphBuilder } from "./builder.mjs";

const MAX_BYTES = 2_000_000;

/** Build the IR of `source`: shared by parseFile and the rewriter, so the edit
 *  floor mints and resolves ids through this one path. */
export async function buildFromSource(source) {
  const parser = await loadSqlParser();
  const { masked, events } = maskSql(source);
  const tree = parser.parse(masked);
  try {
    const builder = new SqlGraphBuilder(source);
    builder.build(tree, events);
    return { builder, hasErrors: tree.rootNode.hasError };
  } finally {
    tree.delete();
  }
}

/** How many ERROR or MISSING nodes the grammar leaves in `source` (its mask
 *  applied): the edit floor's measure, so an edit that breaks the inside of a
 *  statement is caught, not only one that loses a whole statement. */
export async function parseErrorCount(source) {
  const parser = await loadSqlParser();
  const tree = parser.parse(maskSql(source).masked);
  try {
    let n = 0;
    const walk = (x) => { if (x.type === "ERROR" || x.isMissing) n++; for (let i = 0; i < x.childCount; i++) walk(x.child(i)); };
    walk(tree.rootNode);
    return n;
  } finally {
    tree.delete();
  }
}

export function degradedNote(dropped, why) {
  return {
    dropped,
    note: why ?? `the parser could not read ${dropped} construct(s) in this file and dropped them: `
      + "this IR is INCOMPLETE, and anything absent from it may still exist in the source",
  };
}

async function parseFile(filePath, moduleId) {
  const size = statSync(filePath).size;
  const base = { version: "2.0", language: "sql", ...(moduleId ? { modulePath: moduleId } : {}) };
  if (size > MAX_BYTES) {
    const ir = { ...base, nodes: [], edges: [], symbolIndex: [], degraded: degradedNote(1, `the file is ${size} bytes, over the SQL frontend's ${MAX_BYTES}-byte cap (a data dump, most likely): listed, not parsed`) };
    return { ir, dropped: 1 };
  }
  const source = readFileSync(filePath, "utf-8");
  const { builder: b } = await buildFromSource(source);
  return { ir: { ...base, nodes: b.nodes, edges: b.edges, symbolIndex: b.symbolIndex }, dropped: b.dropped };
}

async function runBatch() {
  const files = {};
  const errors = {};
  const rl = createInterface({ input: process.stdin, terminal: false });
  const jobs = [];
  for await (const line of rl) {
    const t = line.trim();
    if (t) jobs.push(t.split("\t"));
  }
  for (const [p, moduleId] of jobs) {
    try {
      const { ir, dropped } = await parseFile(p, moduleId);
      // the damage rides WITH the IR (M-CMD.1), not only in the error map
      if (dropped > 0) ir.degraded ??= degradedNote(dropped);
      files[p] = ir;
      if (dropped > 0) errors[p] = `dropped ${dropped} unparseable construct(s)`;
    } catch (e) {
      errors[p] = String(e?.message ?? e);
    }
  }
  process.stdout.write(JSON.stringify({ files, errors }));
}

const IS_MAIN = !!process.argv[1] && fileURLToPath(import.meta.url).split(/[\\/]/).pop() === process.argv[1].split(/[\\/]/).pop();
const argv = IS_MAIN ? process.argv.slice(2) : [];
if (!IS_MAIN) {
  // imported (the rewriter): no command line to run
} else if (argv[0] === "--batch") {
  await runBatch();
} else {
  const file = argv.find((a) => !a.startsWith("--"));
  if (!file) {
    process.stderr.write("usage: parse_sql.mjs <file> [--module-path <id>] | --batch\n");
    process.exit(2);
  }
  const mpIdx = argv.indexOf("--module-path");
  const moduleId = mpIdx !== -1 ? argv[mpIdx + 1] : undefined;
  try {
    const { ir, dropped } = await parseFile(file, moduleId);
    if (dropped > 0) ir.degraded ??= degradedNote(dropped);
    if (dropped > 0) process.stderr.write(`parse_sql: dropped ${dropped} unparseable construct(s) in ${file}\n`);
    process.stdout.write(JSON.stringify(ir, null, 2));
  } catch (e) {
    process.stderr.write(`parse_sql: ${e?.message ?? e}\n`);
    process.exit(1);
  }
}

export { parseFile };
