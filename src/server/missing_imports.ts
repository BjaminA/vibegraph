// IMPORTS THAT RESOLVE TO NOTHING (2026-10-28, from a field review: a legacy
// server imported five route modules that are not in the tree, so it cannot
// start, and the map drew it as a live process). An import is MISSING when its
// specifier is relative (`./routes/x`) and names no parsed file and no file on
// disk, with the extensions a resolver would try; a package import is never
// missing here (whether it is installed is the package manager's business).
// A program whose own file has one cannot start: said on its server in
// `exposure`, and on its box on the map.

import * as fs from "fs";
import * as path from "path";
import type { ImportEdge } from "./import_graph.ts";

export interface MissingImport { file: string; spec: string; line: number }

const TRY = ["", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".json", ".py", "/index.ts", "/index.tsx", "/index.js", "/index.mjs", "/__init__.py"];

/** Relative imports no parsed file answers and nothing on disk is. `root` null: only the parsed files are asked. */
export function missingImports(edges: readonly ImportEdge[], root: string | null): MissingImport[] {
  const out: MissingImport[] = [];
  const seen = new Set<string>();
  for (const e of edges) {
    if (e.to || !/^\.\.?\//.test(e.spec)) continue;
    const key = `${e.from}|${e.spec}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (root) {
      const base = path.join(root, path.posix.dirname(e.from), e.spec);
      const bare = base.replace(/\.(m?js|cjs)$/, "");
      if ([base, bare].some((b) => TRY.some((x) => fs.existsSync(b + x)))) continue;
    }
    out.push({ file: e.from, spec: e.spec, line: e.line });
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

/** file → what it imports that is missing */
export function missingByFile(m: readonly MissingImport[]): Map<string, MissingImport[]> {
  const out = new Map<string, MissingImport[]>();
  for (const x of m) out.set(x.file, [...(out.get(x.file) ?? []), x]);
  return out;
}

/** The sentence a server or a box carries. */
export function cannotStartNote(ms: readonly MissingImport[]): string {
  const specs = ms.slice(0, 5).map((m) => `\`${m.spec}\` (line ${m.line})`).join(", ");
  return `cannot start: it imports ${specs}${ms.length > 5 ? `, and ${ms.length - 5} more` : ""}, which ${ms.length === 1 ? "is" : "are"} not in the tree`;
}
