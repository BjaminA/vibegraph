#!/usr/bin/env node
// Where a Godot project starts (stdin {files} → stdout {entryPoints}), read
// from what the project files say, never from a name that looks right:
//
//   the main scene     project.godot's run/main_scene         cli, "godot"
//   each autoload      project.godot's [autoload]             cli, "godot"
//   a unit test        `func test_*` in a test_*.gd under a   test, "godot-unit"
//                      folder named test or tests
//   a scene test       a .tscn with a script on its root      test, "godot-scene"
//                      node, under such a folder
//
// NAMED LIMIT: Godot has no test runner of its own. The two test rows are the
// convention GUT, gdUnit and hand-written runners share; a runner with another
// is not seen, and its tests are not listed.

import { GodotProject } from "./project.mjs";

const TEST_FOLDER = /(^|\/)tests?\//;
const base = (f) => f.split("/").pop();
const firstLine = (doc) => String(doc ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? null;

export function discover(files) {
  const g = new GodotProject(Object.fromEntries(Object.entries(files).filter(([, ir]) => ir?.language === "gdscript")));
  const out = [];
  const add = (file, irNodeId, name, kind, framework, label, summary) => out.push({
    id: `${file}:${name}`, kind, file, irNodeId, qualifiedName: `${files[file].modulePath ?? file}:${name}`, label, summary, framework,
  });
  const taken = new Set();
  for (const [rel, ir] of Object.entries(g.files)) {
    if (!ir.godot) continue;
    const main = g.fileOf(ir.godot.mainScene, rel);
    if (main) { taken.add(main); add(main, "module", "module", "cli", "godot", base(main), "the main scene: what the game starts with"); }
    for (const a of ir.godot.autoloads) if (g.scriptOf(a.path, rel)) add(rel, a.node, a.name, "cli", "godot", `${a.name} (autoload)`, `the engine makes ${a.path} when the game starts`);
  }
  for (const [rel, ir] of Object.entries(g.files)) {
    if (!TEST_FOLDER.test(rel) || taken.has(rel)) continue;
    if (ir.scene?.rootScript) {
      const script = g.fileOf(ir.scene.rootScript, rel);
      const doc = script && files[script].nodes.find((n) => n.scriptClass)?.docstring;
      add(rel, "module", "module", "test", "godot-scene", base(rel), firstLine(doc) ?? `runs ${ir.scene.rootScript}`);
    }
    if (!/^test_.*\.gd$/.test(base(rel))) continue;
    for (const n of ir.nodes) {
      if (n.type !== "function_def" || n.parentId !== null || !n.name.startsWith("test_")) continue;
      add(rel, n.id, n.name, "test", "godot-unit", n.name, firstLine(n.docstring) ?? `func ${n.name}(${n.params.join(", ")})`);
    }
  }
  return out;
}

// Main guard by this file's NAME (see discover_rust.mjs).
if (process.argv[1] && /discover_gdscript\.mjs$/.test(process.argv[1])) {
  let raw = "";
  process.stdin.setEncoding("utf-8");
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(JSON.stringify({ entryPoints: discover(JSON.parse(raw).files ?? {}) }));
}
