#!/usr/bin/env node
// The GDScript frontend: VibeGraph IR 2.0 for one .gd script (builder.mjs), or
// for the scene and project files that say which script the engine runs
// (scene.mjs). Speaks parse_cst.py's CLI contract: <file> [--module-path <id>],
// or --batch with "path\tmoduleId" lines on stdin. Grammar: tree-sitter-gdscript
// (prestonknopp, MIT), built by scripts/gen_gdscript_grammar.mjs.
//
// What a call reaches is not decided here: link_gdscript.mjs, over all files.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Parser, Language } from "web-tree-sitter";
import { droppedFloor } from "../parse_errors.mjs";
import { GdBuilder } from "./builder.mjs";
import { readProject, readScene } from "./scene.mjs";

const GRAMMAR = join(dirname(fileURLToPath(import.meta.url)), "..", "grammars", "tree-sitter-gdscript.wasm");

let parser = null;
async function getParser() {
  if (!parser) {
    await Parser.init();
    const lang = await Language.load(GRAMMAR);
    parser = new Parser();
    parser.setLanguage(lang);
  }
  return parser;
}

const degradedNote = (dropped) => ({
  dropped,
  note: `the parser could not read ${dropped} construct(s) in this file and dropped them: `
    + "this IR is INCOMPLETE, and anything absent from it may still exist in the source",
});

export async function parseFile(filePath, moduleId) {
  const source = readFileSync(filePath, "utf-8");
  const ir = { version: "2.0", language: "gdscript", nodes: [], edges: [], symbolIndex: [] };
  if (moduleId) ir.modulePath = moduleId;
  if (/\.tscn$/i.test(filePath)) return { ir: Object.assign(ir, readScene(source)), dropped: 0 };
  if (/\.godot$/i.test(filePath)) return { ir: Object.assign(ir, readProject(source)), dropped: 0 };
  const tree = (await getParser()).parse(source);
  const b = new GdBuilder(source, basename(filePath).replace(/\.gd$/i, ""));
  b.build(tree.rootNode);
  Object.assign(ir, { nodes: b.nodes, edges: b.edges, symbolIndex: b.symbolIndex });
  if (b.globals.size) ir.globalNames = [...b.globals].map(([name, line]) => ({ name, line }));
  const dropped = droppedFloor(b.dropped, tree);
  tree.delete?.();
  return { ir, dropped };
}

async function runBatch() {
  const files = {};
  const errors = {};
  const jobs = [];
  for await (const line of createInterface({ input: process.stdin, terminal: false })) {
    if (line.trim()) jobs.push(line.trim().split("\t"));
  }
  for (const [p, moduleId] of jobs) {
    try {
      const { ir, dropped } = await parseFile(p, moduleId);
      if (dropped > 0) { ir.degraded = degradedNote(dropped); errors[p] = `dropped ${dropped} unparseable construct(s)`; }
      files[p] = ir;
    } catch (e) {
      errors[p] = String(e?.message ?? e);
    }
  }
  process.stdout.write(JSON.stringify({ files, errors }));
}

// Main guard by this file's NAME (see link_rust.mjs).
if (process.argv[1] && /parse_gdscript\.mjs$/.test(process.argv[1])) {
  const argv = process.argv.slice(2);
  const file = argv.find((a) => !a.startsWith("--"));
  if (argv[0] === "--batch") await runBatch();
  else if (!file) { process.stderr.write("usage: parse_gdscript.mjs <file> [--module-path <id>] | --batch\n"); process.exit(2); }
  else {
    const at = argv.indexOf("--module-path");
    try {
      const { ir, dropped } = await parseFile(file, at === -1 ? undefined : argv[at + 1]);
      if (dropped > 0) { ir.degraded = degradedNote(dropped); process.stderr.write(`parse_gdscript: dropped ${dropped} unparseable construct(s) in ${file}\n`); }
      process.stdout.write(JSON.stringify(ir, null, 2));
    } catch (e) { process.stderr.write(`parse_gdscript: ${e?.message ?? e}\n`); process.exit(1); }
  }
}
