// CANDIDATE COMPONENTS (RoadmapV2 1B), one door: facts in, a candidate view
// out. Evidence (arch_candidates_evidence.ts), blocks (_blocks.ts), partition
// (_partition.ts), and here the answer: which files and entry points each
// candidate holds, what serves several, what starts others, and what was left
// alone and why. Pure, zero tokens, writes nothing. The boundaries between
// candidates are arch_candidates_view.ts.
//
// Every eligible entry point and file ends in at least one place: a component,
// a shared service, wiring, unassigned or not covered. The symbols in none of
// them, partly read files and packages are arch_candidates_report.ts.

import { createHash } from "node:crypto";
import { buildBlocks } from "./arch_candidates_blocks.ts";
import { buildEvidence, type CandidateFacts } from "./arch_candidates_evidence.ts";
import { partitionByEvidence } from "./arch_candidates_partition.ts";
import { reasonsOf, some } from "./arch_candidates_reasons.ts";
import { packagesSpanned, reportOf } from "./arch_candidates_report.ts";
import { relationsOf } from "./arch_candidates_view.ts";
import { CANDIDATE_LIMITS, CANDIDATE_PARAMETERS, type ArchCandidates, type BlockGraph, type CandidateComponent, type CandidateParameters, type ComponentModule, type Evidence, type EvidenceEdge, type EvidenceGraph, type PackageFiles, type Partition, type PartitionStep, type SharedService, type Unit, type Wiring } from "./arch_candidates_types.ts";

export type { CandidateFacts } from "./arch_candidates_evidence.ts";

export const evidenceOfEdge = (e: EvidenceEdge): Evidence => ({ type: e.type, from: e.from, to: e.to, at: `${e.file}:${e.line}`, ...(e.notJoining ? { notJoining: e.notJoining } : {}) });
const hash = (parts: string[]) => createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 8);
const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort();
const folderOf = (f: string) => (f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "");
const baseOf = (f: string) => f.slice(f.lastIndexOf("/") + 1);

/** The bare names a group is known by. Folders are left out, so moving a folder
 *  keeps the id, unless two groups have the same names and stores: then their
 *  paths tell them apart, and the id can change with the folder. */
function identity(units: Unit[], stores: string[]): string[][] {
  const bare = (u: Unit) => (u.name === "module" ? baseOf(u.file) : u.name);
  const entries = units.filter((u) => u.entry).map(bare);
  const all = units.filter((u) => u.kind !== "remainder").map(bare);
  const names = sorted(all.length ? all : units.map(bare));
  return [entries.length ? sorted(entries) : names, [...sorted(stores), ...names], sorted(units.map((u) => u.id))];
}

/** Ids from names; where two groups share them, more is added until they differ. */
function idsFor(kind: string, groups: Array<{ units: Unit[]; stores: string[] }>): string[] {
  const keys = groups.map((g) => identity(g.units, g.stores));
  const at = (i: number, depth: number) => keys[i].slice(0, depth).flat().join("\n");
  return groups.map((_, i) => {
    let depth = 1;
    while (depth < 3 && groups.some((__, j) => j !== i && at(j, depth) === at(i, depth))) depth++;
    return `${kind}:${hash([at(i, depth)])}`;
  });
}

export interface CandidateRun { view: ArchCandidates; evidence: EvidenceGraph; graph: BlockGraph; partition: Partition }
/** The packages stay out of CandidateFacts, so the evidence and the partition cannot read them. */
type ReportedFacts = CandidateFacts & { packages?: ReadonlyArray<PackageFiles> };

export function buildCandidates(facts: ReportedFacts, opts: { parameters?: Partial<CandidateParameters>; partition?: PartitionStep } = {}): CandidateRun {
  const p = { ...CANDIDATE_PARAMETERS, ...opts.parameters };
  const evidence = buildEvidence(facts);
  const graph = buildBlocks(evidence, p);
  const partition = (opts.partition ?? partitionByEvidence)(graph, evidence, p);
  return { view: assemble(facts, evidence, graph, partition, p), evidence, graph, partition };
}

function assemble(facts: ReportedFacts, ev: EvidenceGraph, g: BlockGraph, part: Partition, p: CandidateParameters): ArchCandidates {
  // ── the groups, and what each one is ──────────────────────────────────
  const blocksOf = new Map<number, number[]>();
  for (const b of g.blocks) {
    if (g.followers.has(b.id)) continue;
    // a block claimed by several parts is listed in each, not in one of its own
    for (const r of part.also.get(b.id) ?? [part.group.get(b.id)!]) (blocksOf.get(r) ?? blocksOf.set(r, []).get(r)!).push(b.id);
  }
  const storesOf = new Map<number, string[]>();
  for (const [s, r] of part.keeps) (storesOf.get(r) ?? storesOf.set(r, []).get(r)!).push(s);
  const from = new Map<string, EvidenceEdge[]>(), into = new Map<string, EvidenceEdge[]>();
  for (const e of ev.edges) { (from.get(e.from) ?? from.set(e.from, []).get(e.from)!).push(e); (into.get(e.to) ?? into.set(e.to, []).get(e.to)!).push(e); }

  type Made = { root: number; blocks: number[]; units: Unit[]; stores: string[]; kind: "component" | "shared" | "wiring" | "alone" };
  const made: Made[] = [];
  for (const [root, ids] of [...blocksOf].sort((a, b) => a[0] - b[0])) {
    const units = ids.flatMap((b) => g.blocks[b].units).map((u) => ev.units.get(u)!);
    const stores = (storesOf.get(root) ?? []).sort();
    const inside = new Set(units.map((u) => u.id));
    const tied = stores.length > 0 || units.some((u) => (from.get(u.id) ?? []).some((e) => !e.notJoining && inside.has(e.to)) || (from.get(u.id) ?? []).some((e) => e.type === "read"));
    const kind = ids.some((b) => part.shared.has(b)) ? "shared"
      : ids.some((b) => part.wiring.has(b)) && !stores.length ? "wiring"
        : tied || units.some((u) => u.entry) ? "component" : "alone";
    made.push({ root, blocks: ids, units, stores, kind });
  }
  const comps = made.filter((m) => m.kind === "component"), served = made.filter((m) => m.kind === "shared"), starts = made.filter((m) => m.kind === "wiring");
  const compIds = idsFor("component", comps), sharedIds = idsFor("shared", served);
  const homesOf = new Map<string, string[]>();
  comps.forEach((c, i) => { for (const u of c.units) (homesOf.get(u.id) ?? homesOf.set(u.id, []).get(u.id)!).push(compIds[i]); });
  const servedUnits = new Set(served.flatMap((m) => m.units.map((u) => u.id))), startUnits = new Set(starts.flatMap((m) => m.units.map((u) => u.id)));
  const storeHome = new Map(comps.flatMap((c, i) => c.stores.map((s): [string, string] => [s, compIds[i]])));
  const why = reasonsOf({ ev, g, part, parameters: p, from, into, homes: (u) => homesOf.get(u) ?? [], standing: (u) => (homesOf.has(u) ? "component" : servedUnits.has(u) ? "shared" : startUnits.has(u) ? "starting" : "unassigned") });

  // ── files: where most of their symbols are ───────────────────────────
  const byFile = new Map<string, Unit[]>();
  for (const u of ev.units.values()) (byFile.get(u.file) ?? byFile.set(u.file, []).get(u.file)!).push(u);
  const files: Record<string, string[]> = {}, basis = new Map<string, "evidence" | "location">();
  const unassigned: ArchCandidates["unassigned"] = [];
  const held = new Set<string>(); // accounted for outside the tree
  const tests = new Map<string, string[]>(), generated = new Map<string, string[]>();
  const symbolsOf = (file: string) => { const all = byFile.get(file)!; const named = all.filter((u) => u.kind !== "remainder"); return named.length ? named : all; };
  const majority = (votes: string[][]): string[] => {
    const n = new Map<string, number>();
    for (const v of votes) for (const c of v) n.set(c, (n.get(c) ?? 0) + 1);
    return [...n].filter(([, c]) => c > votes.length * p.majority).map(([c]) => c);
  };
  for (const file of sorted(byFile.keys())) {
    const units = symbolsOf(file);
    const follower = units[0].follower;
    if (follower) {
      // a test sits with what it tests, generated code with what uses it
      const near = byFile.get(file)!.flatMap((u) => [...(from.get(u.id) ?? []).map((e) => e.to), ...(into.get(u.id) ?? []).map((e) => e.from)]).filter((id) => homesOf.has(id));
      files[file] = majority(sorted(near).map((id) => homesOf.get(id)!));
      for (const c of files[file]) { const m = follower === "test" ? tests : generated; (m.get(c) ?? m.set(c, []).get(c)!).push(file); }
      if (!files[file].length) unassigned.push({ id: file, reason: why.follower(follower, near.length > 0) });
      continue;
    }
    const placed = units.filter((u) => homesOf.has(u.id));
    files[file] = placed.length > units.length * p.majority ? sorted(placed.flatMap((u) => homesOf.get(u.id)!)) : [];
    if (files[file].length) { basis.set(file, "evidence"); continue; }
    if (units.some((u) => servedUnits.has(u.id) || startUnits.has(u.id)) || (byFile.get(file)!.some((u) => startUnits.has(u.id)))) { held.add(file); continue; }
    const defines = sorted([...ev.stores].filter(([, s]) => s.definedBy.has(file)).map(([s]) => storeHome.get(s) ?? ""));
    if (defines.length === 1 && defines[0]) { files[file] = defines; basis.set(file, "evidence"); continue; }
    unassigned.push({ id: file, reason: why.file(byFile.get(file)!, units, defines.length) });
  }
  // a file no frontend reads: weak evidence, from where it is kept and nothing else
  for (const n of [...facts.notCovered].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const beside = [...byFile.keys()].filter((f) => folderOf(f) === folderOf(n.id));
    const homes = sorted(beside.map((f) => files[f].join("|")));
    const agree = beside.length >= p.neighbours && homes.length === 1 && homes[0] !== "" && !homes[0].includes("|");
    files[n.id] = agree ? [homes[0]] : [];
    if (agree) basis.set(n.id, "location");
  }

  // ── the records ───────────────────────────────────────────────────────
  const inside = (units: Unit[], stores: string[]) => {
    const own = new Set([...units.map((u) => u.id), ...stores]);
    return units.flatMap((u) => from.get(u.id) ?? []).filter((e) => own.has(e.to)).map(evidenceOfEdge);
  };
  const entryIds = (units: Unit[]) => sorted(units.flatMap((u) => (u.entry ? [u.entry] : [])));
  const report = reportOf({ files: facts.files, packages: facts.packages ?? [], units: ev.units.values(), placed: (id) => homesOf.has(id) || servedUnits.has(id) || startUnits.has(id), reasonOf: why.alone });
  const components: CandidateComponent[] = comps.map((c, i) => {
    const id = compIds[i];
    const entries = entryIds(c.units);
    const mod = new Map<string, ComponentModule>();
    for (const u of c.units) { const m = mod.get(u.file) ?? mod.set(u.file, { file: u.file, symbols: [], basis: "evidence" }).get(u.file)!; if (u.kind !== "remainder") m.symbols.push(u.id); }
    for (const [f, hs] of Object.entries(files)) if (hs.includes(id) && !mod.has(f) && basis.has(f)) mod.set(f, { file: f, symbols: [], basis: basis.get(f)! });
    const names = sorted(c.units.filter((u) => u.entry).map((u) => u.name)), any = sorted(c.units.filter((u) => u.kind !== "remainder").map((u) => u.name));
    return {
      id, label: `around ${some(names.length ? names : any.length ? any : sorted(mod.keys()))}`,
      entryPoints: entries, modules: [...mod.values()].map((m) => ({ ...m, symbols: m.symbols.sort() })).sort((a, b) => (a.file < b.file ? -1 : 1)),
      stores: c.stores, overlapping: sorted(c.units.filter((u) => homesOf.get(u.id)!.length > 1).map((u) => u.id)),
      reasons: why.component(c),
      evidence: inside(c.units, c.stores), tests: tests.get(id) ?? [], generated: generated.get(id) ?? [],
      packages: packagesSpanned([...mod.values()], report.packages),
    };
  });
  const users = (units: Unit[]) => { const own = new Set(units.map((u) => u.id)); return units.flatMap((u) => into.get(u.id) ?? []).filter((e) => !own.has(e.from)); };
  const shared: SharedService[] = served.map((m, i) => ({
    id: sharedIds[i], kind: "code" as const, files: sorted(m.units.map((u) => u.file)), symbols: sorted(m.units.map((u) => u.id)),
    usedBy: sorted(users(m.units).flatMap((e) => homesOf.get(e.from) ?? [])),
    reason: why.sharedCode(m), evidence: users(m.units).map(evidenceOfEdge),
  }));
  for (const s of sorted(part.sharedStores.keys())) {
    const w = (into.get(s) ?? []);
    shared.push({ id: `shared:${s}`, kind: "store", files: [], symbols: [s], usedBy: sorted(w.flatMap((e) => homesOf.get(e.from) ?? [])), reason: why.sharedStore(s), evidence: w.map(evidenceOfEdge) });
  }
  const wiring: Wiring[] = starts.map((m) => {
    const out = m.units.flatMap((u) => from.get(u.id) ?? []).filter((e) => !m.units.some((u) => u.id === e.to));
    const started = (e: EvidenceEdge) => { const f = ev.units.get(e.to)?.file; return homesOf.get(e.to) ?? (f ? (ev.entriesOf.get(f) ?? []).flatMap((u) => homesOf.get(u) ?? []) : []); };
    return { symbols: sorted(m.units.map((u) => u.id)), files: sorted(m.units.map((u) => u.file)), starts: sorted(out.flatMap(started)), reason: why.start(m), evidence: out.map(evidenceOfEdge) };
  });
  const placedEntries: Record<string, string[]> = {};
  for (const e of [...facts.entryPoints].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const u = ev.unitOfEntry.get(e.id);
    placedEntries[e.id] = u ? sorted(homesOf.get(u) ?? (ev.units.get(u)!.follower ? files[ev.units.get(u)!.file] ?? [] : [])) : [];
    if (!placedEntries[e.id].length && (!u || (!servedUnits.has(u) && !startUnits.has(u)))) unassigned.push({ id: e.id, reason: u ? why.alone(ev.units.get(u)!) : "no file the parsers read holds it" });
  }
  const rel = relationsOf({ ev, components, homesOf, storeHome, shared, wiring, parameters: p });
  const symbols = [...ev.units.values()].filter((u) => u.kind !== "remainder").length;
  return {
    format: "vibegraph.arch-candidates", version: 1, status: "derived",
    notice: "Candidate components, derived from the code. Nobody has approved them, and they change no group, map or export.",
    system: { files: byFile.size + facts.notCovered.length, entryPoints: facts.entryPoints.length, symbols, components: components.length },
    ...(rel.subsystems.length ? { subsystems: rel.subsystems } : {}),
    components: components.sort((a, b) => (a.id < b.id ? -1 : 1)), shared, wiring, overlaps: rel.overlaps, boundaries: rel.boundaries,
    ...(rel.notListed ? { boundariesNotListed: rel.notListed } : {}),
    cycles: g.cycles.map((c) => ({ members: c.members, keptWhole: c.keptWhole, evidence: c.edges.map(evidenceOfEdge) })).sort((a, b) => (a.members[0] < b.members[0] ? -1 : 1)),
    unassigned: unassigned.sort((a, b) => (a.id < b.id ? -1 : 1)),
    notCovered: [...facts.notCovered].sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => ({ id: n.id, reason: `${n.reason}${basis.get(n.id) === "location" ? "; placed only by where it is kept, beside files of one component" : ""}` })),
    ...report, edges: ev.edges.map(evidenceOfEdge),
    placements: { entryPoints: placedEntries, files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) },
    parameters: p, limits: CANDIDATE_LIMITS,
  };
}
