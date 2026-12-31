// WHAT A CANDIDATE VIEW ALSO REPORTS (RoadmapV2 1B): the symbols no part
// holds, the files a parser read only in part, and the package of each file.
// Read AFTER every placement is made. Nothing here is handed to the evidence,
// the blocks or the partition, so none of it can join or split anything.

import { unreadFiles } from "./read_status.ts";
import type { CandidateComponent, CandidateReport, PackageFiles, Unit } from "./arch_candidates_types.ts";

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The parser's own words for what it dropped, when its mark carries them. */
function noteOf(ir: unknown): string | undefined {
  const mark = (ir as { degraded?: unknown } | undefined)?.degraded;
  if (typeof mark === "string") return mark;
  const note = (mark as { note?: unknown } | null | undefined)?.note;
  return typeof note === "string" && note ? note : undefined;
}

export function reportOf(input: {
  files: Record<string, unknown>;
  packages: ReadonlyArray<PackageFiles>;
  units: Iterable<Unit>;
  /** is the unit in a component, a shared service or a start? */
  placed: (id: string) => boolean;
  reasonOf: (u: Unit) => string;
}): CandidateReport {
  const unassignedSymbols: CandidateReport["unassignedSymbols"] = [];
  const followed = new Set<string>();
  let symbols = 0;
  for (const u of input.units) {
    if (u.kind === "remainder") continue;
    if (u.follower) { followed.add(u.file); symbols++; continue; }
    if (!input.placed(u.id)) unassignedSymbols.push({ id: u.id, reason: input.reasonOf(u) });
  }
  return {
    unassignedSymbols: unassignedSymbols.sort(byId),
    ...(symbols ? { followers: { files: followed.size, symbols, rule: "a test or generated file is accounted for whole, so its functions and classes are not listed here: the file is listed with a component's tests or generated code, or under unassigned with the reason" } } : {}),
    partlyRead: unreadFiles(input.files).map((f) => ({ id: f.file, reason: noteOf(input.files[f.file]) ?? f.why })).sort(byId),
    packages: input.packages.map((p) => ({ id: p.id, files: [...p.files].sort() })).sort(byId),
  };
}

/** The packages a component's modules are in. */
export function packagesSpanned(modules: CandidateComponent["modules"], packages: ReadonlyArray<PackageFiles>): string[] {
  const own = new Set(modules.map((m) => m.file));
  return packages.filter((p) => p.files.some((f) => own.has(f))).map((p) => p.id).sort();
}
