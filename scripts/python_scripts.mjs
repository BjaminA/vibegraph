// What a Python package declares it runs (2026-10-30, a field review: a
// package's commands, declared as console scripts, were found only when
// another rule happened to see them). The Python counterpart of
// package_entries.mjs, read per package folder:
//
//   pyproject.toml  [project.scripts] / [project.gui-scripts] / [tool.poetry.scripts]
//                   name = "pkg.cli:main"
//   setup.cfg       [options.entry_points]  console_scripts = \n  name = pkg.cli:main
//   setup.py        entry_points={"console_scripts": ["name = pkg.cli:main"]}
//
// Each target "module:function" becomes the function's cli entry, with the
// package's own words as its evidence. A function some other rule already
// seeded as public API is that program's start, so the entry takes its id.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const SKIP = new Set(["node_modules", "dist", "build", "out", ".venv", "venv", "site-packages", "__pycache__"]);
const TARGET = /^([A-Za-z_][\w.]*):([A-Za-z_]\w*)$/;

function tomlScripts(text) {
  const out = [];
  let on = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const sec = /^\[([^\]]+)\]$/.exec(line);
    if (sec) { on = ["project.scripts", "project.gui-scripts", "tool.poetry.scripts"].includes(sec[1].trim()); continue; }
    if (!on) continue;
    const m = /^["']?([\w.-]+)["']?\s*=\s*["']([^"']+)["']/.exec(line);
    if (m) out.push({ name: m[1], target: m[2].split("[")[0].trim() });
  }
  return out;
}

function cfgScripts(text) {
  const out = [];
  let section = "", inConsole = false;
  for (const raw of text.split(/\r?\n/)) {
    let line = raw;
    const sec = /^\[([^\]]+)\]\s*$/.exec(line.trim());
    if (sec) { section = sec[1].trim(); inConsole = false; continue; }
    if (section !== "options.entry_points") continue;
    if (/^console_scripts\s*=/.test(line.trim())) { inConsole = true; line = line.split("=").slice(1).join("=").trim(); if (!line) continue; }
    else if (/^\S/.test(line)) inConsole = false;
    if (!inConsole) continue;
    const m = /^\s*([\w.-]+)\s*=\s*([\w.:]+)/.exec(line);
    if (m) out.push({ name: m[1], target: m[2] });
  }
  return out;
}

function setupPyScripts(text) {
  if (!/console_scripts/.test(text)) return [];
  return [...text.matchAll(/["']\s*([\w.-]+)\s*=\s*([A-Za-z_][\w.]*:[A-Za-z_]\w*)\s*["']/g)].map((m) => ({ name: m[1], target: m[2] }));
}

/** Every console script declared under root (depth ≤ 3): its manifest, name and target. */
export function readPythonScripts(absRoot) {
  const out = [];
  const walk = (dir, rel, depth) => {
    for (const [file, read] of [["pyproject.toml", tomlScripts], ["setup.cfg", cfgScripts], ["setup.py", setupPyScripts]]) {
      const p = join(dir, file);
      if (!existsSync(p)) continue;
      let text = "";
      try { text = readFileSync(p, "utf-8"); } catch { continue; }
      for (const s of read(text)) if (TARGET.test(s.target)) out.push({ manifest: rel ? `${rel}/${file}` : file, dir: rel, ...s });
    }
    if (depth >= 3) return;
    let ents = [];
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) if (e.isDirectory() && !e.name.startsWith(".") && !SKIP.has(e.name)) walk(join(dir, e.name), rel ? `${rel}/${e.name}` : e.name, depth + 1);
  };
  walk(absRoot, "", 0);
  return out;
}

/** The cli entries the console scripts name, in the parsed files. */
export function pythonScriptEntries(scripts, files) {
  const byModule = new Map();
  for (const [f, ir] of Object.entries(files)) if (typeof ir?.modulePath === "string") byModule.set(ir.modulePath, f);
  const out = [];
  for (const s of scripts) {
    const [, mod, fn] = TARGET.exec(s.target);
    const prefix = s.dir ? `${s.dir.split("/").join(".")}.` : "";
    const file = byModule.get(mod) ?? byModule.get(`${prefix}${mod}`) ?? byModule.get(`src.${mod}`) ?? byModule.get(`${prefix}src.${mod}`);
    const node = file && (files[file].nodes ?? []).find((n) => n.type === "function_def" && n.name === fn && !n.parentId);
    if (!node || out.some((e) => e.id === `${file}:${fn}`)) continue;
    out.push({
      id: `${file}:${fn}`, kind: "cli", file, irNodeId: node.id, qualifiedName: `${files[file].modulePath}:${fn}`, label: s.name,
      summary: `a console script: \`${s.name}\` runs ${s.target} (${s.manifest})`, framework: "console-script",
      metadata: { script: s.name, manifest: s.manifest, upgrades: "public_api" },
    });
  }
  return out;
}
