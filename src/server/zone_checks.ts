// What a zone's writers and readers make checkable with no rule stated
// (2026-10-28, the three checks a field review named for file_zones.ts):
//   - more than one PROCESS writes it (a second writer is where two shapes,
//     two merge rules and a missing provenance file come from);
//   - its writers DISAGREE on the top-level shape (an array against an object);
//   - a reader EXPECTS a shape some writer does not produce (it casts the
//     file to a list and calls `.map`, while another writer writes an object).
// Every shape is the one file_zones.ts read from the code, with its reason;
// a writer whose shape is not known never disagrees.

import type { FileOp, FileZone, Shape } from "./file_zones.ts";

export interface ZoneFinding {
  /** `browser-write` (2026-10-29): store_placement.ts; `schema-table` /
   *  `schema-column` (2026-11-01, M-SQL): sql_schema.ts */
  kind: "multi-writer" | "shape-disagreement" | "reader-shape" | "browser-write" | "schema-table" | "schema-column" | "database-binding";
  severity: "high" | "review" | "info";
  zone: string;
  file: string;
  line: number;
  title: string;
  evidence: string[];
}

const at = (o: FileOp) => `${o.fn} (${o.file}:${o.line})${o.via ? ` through ${o.via}` : ""}`;
const article = (s: Shape) => (s === "array" ? "an array" : s === "object" ? "an object" : "text");

/** `processOf`: the process a file runs in (a cluster, a package); null when not known */
export function zoneFindings(zones: readonly FileZone[], processOf: (file: string) => string | null): ZoneFinding[] {
  const out: ZoneFinding[] = [];
  for (const z of zones) {
    if (!z.writers.length) continue;
    const procs = new Map<string, FileOp[]>();
    for (const w of z.writers) { const p = processOf(w.file) ?? w.file; procs.set(p, [...(procs.get(p) ?? []), w]); }
    if (procs.size > 1) {
      out.push({
        kind: "multi-writer", severity: "review", zone: z.family, file: z.writers[0].file, line: z.writers[0].line,
        title: `${procs.size} processes write \`${z.family}\``,
        evidence: [...procs].map(([p, ws]) => `${p}: ${ws.map(at).join(", ")}`),
      });
    }
    const shaped = z.writers.filter((w) => w.shape && w.shape !== "text");
    const shapes = new Set(shaped.map((w) => w.shape!));
    if (shapes.size > 1) {
      out.push({
        kind: "shape-disagreement", severity: "high", zone: z.family, file: shaped[0].file, line: shaped[0].line,
        title: `the writers of \`${z.family}\` disagree on its shape: ${[...shapes].map(article).join(" and ")}`,
        evidence: shaped.map((w) => `${at(w)} writes ${article(w.shape!)}: ${w.shapeWhy}`),
      });
    }
    for (const r of z.readers) {
      if (!r.expects || r.expects === "either" || r.expects === "text") continue;
      const other = shaped.filter((w) => w.shape !== r.expects);
      if (!other.length) continue;
      out.push({
        kind: "reader-shape", severity: "high", zone: z.family, file: r.file, line: r.line,
        title: `${r.fn} reads \`${z.family}\` as ${article(r.expects)}, and ${other.length === 1 ? "a writer writes" : "writers write"} ${article(other[0].shape!)}`,
        evidence: [`${at(r)}: ${r.expectsWhy}`, ...other.map((w) => `${at(w)} writes ${article(w.shape!)}: ${w.shapeWhy}`)],
      });
    }
  }
  return out;
}
