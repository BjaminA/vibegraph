// Where code runs, for a project on disk (2026-10-28): runs_in.ts with the
// facts it needs from beyond the IR, read once here so every reader (the CLI,
// `findings`, `check`, the map) places a file the same way:
//   - the workspace packages, so an import by package name is followed;
//   - each package.json folder among the parsed files' ancestors, and whether
//     it depends on a browser framework or bundler;
//   - the discovered entry points.

import * as fs from "fs";
import * as path from "path";
import { computeRunsIn, type RunsInReport } from "./runs_in.ts";
import { importGraph, workspacePackages, type ImportEdge } from "./import_graph.ts";

/** A dependency that says the package's code is sent to a browser (or a
 *  mobile web view): a UI framework or a bundler for one. */
const BROWSER_DEPS = /^(react|react-dom|next|vue|nuxt|svelte|@sveltejs\/kit|@angular\/core|solid-js|preact|lit|@remix-run\/react|astro|vite|webpack|parcel|@capacitor\/core|expo|react-native|jquery)$/;

export function packageRuntimes(root: string, files: string[]): Array<{ dir: string; browser: boolean }> {
  const dirs = new Set<string>();
  for (const f of files) {
    const parts = f.split("/");
    for (let i = 0; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  const out: Array<{ dir: string; browser: boolean }> = [];
  for (const d of [...dirs].sort()) {
    if (d.split("/").some((s) => s === "node_modules" || s.startsWith("."))) continue;
    const p = path.join(root, d, "package.json");
    if (!fs.existsSync(p)) continue;
    let deps: string[] = [];
    try {
      const j = JSON.parse(fs.readFileSync(p, "utf-8"));
      deps = [...Object.keys(j.dependencies ?? {}), ...Object.keys(j.devDependencies ?? {}), ...Object.keys(j.peerDependencies ?? {})];
    } catch { continue; }
    out.push({ dir: d, browser: deps.some((x) => BROWSER_DEPS.test(x)) });
  }
  return out;
}

interface EnvLike { files: Record<string, unknown>; entryPoints?: ReadonlyArray<{ file?: string; kind?: string; framework?: string | null }> }

export function runsInForProject(root: string | null, env: EnvLike, edges?: ImportEdge[]): RunsInReport {
  const files = env.files as never;
  const graph = edges ?? importGraph(files, root ? workspacePackages(root) : []);
  return computeRunsIn(files, graph, { entryPoints: env.entryPoints ?? [], packages: root ? packageRuntimes(root, Object.keys(env.files)) : [] });
}
