// The package roots of a project: every directory among the parsed files'
// ancestors that holds a manifest (moved out of arch_envelope.ts 2026-10-29,
// so the process identity, process_identity.ts, reads the same roots the
// architecture clusters by without loading the map's whole pipeline).

import * as fs from "fs";
import * as path from "path";

const MANIFESTS = ["package.json", "pyproject.toml", "setup.py", "Cargo.toml", "go.mod", "requirements.txt"];

/** Every project-relative directory, among the parsed files' ancestors, that
 *  holds a package manifest. "" when the root does. Read, never guessed. */
export function manifestDirsFor(root: string | null, files: string[]): string[] {
  if (!root) return [];
  const dirs = new Set<string>();
  for (const f of files) {
    const parts = f.split("/");
    for (let i = 0; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  const out: string[] = [];
  for (const d of [...dirs].sort()) {
    if (d.split("/").some((s) => s === "node_modules" || s.startsWith("."))) continue;
    if (MANIFESTS.some((m) => fs.existsSync(path.join(root, d, m)))) out.push(d);
  }
  return out;
}
