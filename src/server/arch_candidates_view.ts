// What lies BETWEEN candidate components (RoadmapV2 1B): for each pair, the
// evidence kept inside each side, the evidence that crosses, and each shared
// service, shared store or start both sides meet in, with one line of code for
// each side, so a person can see why the line is there; workflows that pass
// through several; and groups of components that calls or imports link. Links
// here are outside the tree: they move nothing.

import type { Boundary, CandidateComponent, CandidateParameters, Evidence, EvidenceEdge, EvidenceGraph, MeetingPoint, Overlap, SharedService, SideLine, Wiring } from "./arch_candidates_types.ts";

interface Input {
  ev: EvidenceGraph;
  components: CandidateComponent[];
  homesOf: Map<string, string[]>;
  storeHome: Map<string, string>;
  shared: SharedService[];
  wiring: Wiring[];
  parameters: CandidateParameters;
}
const evidence = (e: EvidenceEdge): Evidence => ({ type: e.type, from: e.from, to: e.to, at: `${e.file}:${e.line}`, ...(e.notJoining ? { notJoining: e.notJoining } : {}) });
const JOINS = new Set(["call", "import"]);
const HOPS = new Set(["launch", "crossing"]);

/** A record both sides may meet in, with one line for each component it ties. */
interface Met { kind: MeetingPoint["kind"]; ref: string; name: string; lines: Map<string, SideLine> }
interface Reached { side: string; mounts?: string[] }

/** One of the record's own lines for each component, and how many it has: one
 *  that names the component before one that hooks up its file, and one that may
 *  join before one that may not. */
function linePerSide(uses: Evidence[], reaches: (e: Evidence) => Reached[]): Map<string, SideLine> {
  const out = new Map<string, SideLine>();
  const rank = (e: { mounts?: string[]; notJoining?: string }) => (e.mounts ? 2 : 0) + (e.notJoining ? 1 : 0);
  for (const e of uses) for (const { side, mounts } of reaches(e)) {
    const had = out.get(side), line = { ...e, of: (had?.of ?? 0) + 1, ...(mounts ? { mounts } : {}) };
    if (!had || rank(line) < rank(had)) out.set(side, line); else had.of++;
  }
  return out;
}

export function relationsOf({ ev, components, homesOf, storeHome, shared, wiring, parameters }: Input) {
  const homes = (id: string) => homesOf.get(id) ?? (storeHome.has(id) ? [storeHome.get(id)!] : []);
  const key = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

  // ── what crosses each pair ────────────────────────────────────────────
  const crossing = new Map<string, EvidenceEdge[]>();
  for (const e of ev.edges) {
    const a = homes(e.from), b = homes(e.to);
    if (a.some((x) => b.includes(x))) continue;
    for (const x of a) for (const y of b) { const k = key(x, y); (crossing.get(k) ?? crossing.set(k, []).get(k)!).push(e); }
  }
  const inside = new Map(components.map((c) => [c.id, c.evidence.filter((e) => !e.notJoining).length])), overlapping = new Map(components.map((c) => [c.id, c.overlapping]));

  // ── what both sides meet in ───────────────────────────────────────────
  const metBy = new Map<string, Array<{ met: Met; ids: string[] }>>(); // component → what serves or starts it
  const meet = (ids: string[], met: Met) => { for (const a of ids) (metBy.get(a) ?? metBy.set(a, []).get(a)!).push({ met, ids }); };
  for (const s of shared) meet(s.usedBy, { kind: s.kind, ref: s.id, name: `${s.symbols.slice(0, 2).join(", ")}${s.symbols.length > 2 ? ` and ${s.symbols.length - 2} more` : ""}`, lines: linePerSide(s.evidence, (e) => (homesOf.get(e.from) ?? []).map((side) => ({ side }))) });
  /** The components a start's line reaches: the one it names, else those with
   *  an entry point in the file it hooks up. The rule that filled `starts`. */
  const started = (e: Evidence): Reached[] => {
    const direct = homesOf.get(e.to);
    if (direct) return direct.map((side) => ({ side }));
    const by = new Map<string, string[]>();
    for (const u of ev.entriesOf.get(ev.units.get(e.to)?.file ?? "") ?? []) for (const c of homesOf.get(u) ?? []) (by.get(c) ?? by.set(c, []).get(c)!).push(u);
    return [...by].map(([side, mounts]) => ({ side, mounts: mounts.sort() }));
  };
  for (const w of wiring) meet(w.starts, { kind: "start", ref: w.symbols[0], name: `the start ${w.symbols[0]}`, lines: linePerSide(w.evidence, started) });
  // A pair with evidence that crosses it is always listed. The limit is on the
  // pairs that only meet in something: the first ones in id order are listed
  // and the rest are counted, each pair once however many things it meets in.
  // One component at a time, so what is not listed is counted and not stored.
  const both = new Map<string, Met[]>(); // pair → what serves or starts both
  let onlyMeeting = 0, notListed = 0;
  for (const a of [...metBy.keys()].sort()) {
    const others = new Map<string, Met[]>();
    for (const { met, ids } of metBy.get(a)!) for (const b of ids) if (b > a) (others.get(b) ?? others.set(b, []).get(b)!).push(met);
    for (const b of [...others.keys()].sort()) {
      const k = key(a, b);
      if (!crossing.has(k) && ++onlyMeeting > parameters.listedBoundaries) notListed++; else both.set(k, others.get(b)!);
    }
  }
  const boundaries: Boundary[] = [...new Set([...crossing.keys(), ...both.keys()])].sort().map((k) => {
    const [a, b] = k.split("\n");
    const cross = crossing.get(k) ?? [], met = (both.get(k) ?? []).sort((x, y) => (`${x.name}\n${x.ref}` < `${y.name}\n${y.ref}` ? -1 : 1));
    return {
      a, b, reason: reasonFor(cross, met.map((m) => m.name), overlapping.get(a)!.filter((u) => homes(u).includes(b)), inside.get(a)!, inside.get(b)!), inside: { a: inside.get(a)!, b: inside.get(b)! },
      crossing: cross.map(evidence), shared: met.map((m) => ({ kind: m.kind, ref: m.ref, a: m.lines.get(a)!, b: m.lines.get(b)! })),
    };
  });

  // ── workflows through several components ──────────────────────────────
  const next = new Map<string, EvidenceEdge[]>();
  for (const e of ev.edges) if (JOINS.has(e.type) || HOPS.has(e.type) || e.type === "read" || e.type === "shared-write") (next.get(e.from) ?? next.set(e.from, []).get(e.from)!).push(e);
  const overlaps: Overlap[] = [];
  for (const u of [...ev.units.values()].filter((x) => x.entry && homesOf.has(x.id)).sort((x, y) => (x.id < y.id ? -1 : 1))) {
    const home = homesOf.get(u.id)!;
    const seen = new Set([u.id]), queue = [u.id], out: EvidenceEdge[] = [], reached = new Set<string>();
    let stopped = false;
    // breadth first, through its own component; it notes where it leaves and does not follow
    for (let i = 0; i < queue.length; i++) {
      for (const e of next.get(queue[i]) ?? []) {
        const to = homes(e.to);
        if (!to.length) continue;
        if (!to.some((c) => home.includes(c))) { out.push(e); for (const c of to) reached.add(c); continue; }
        if (seen.has(e.to) || !ev.units.has(e.to)) continue;
        if (seen.size >= parameters.walkUnits) { stopped = true; break; }
        seen.add(e.to);
        queue.push(e.to);
      }
      if (stopped) break;
    }
    if (reached.size || home.length > 1 || stopped) overlaps.push({ entryPoint: u.entry!, home, reaches: [...reached].sort(), evidence: out.map(evidence), ...(stopped ? { stopped: true as const } : {}) });
  }

  // ── subsystems: components that calls or imports link, in either direction ──
  const up = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (up.has(r)) r = up.get(r)!; return r; };
  for (const [k, es] of crossing) {
    if (!es.some((e) => JOINS.has(e.type) && !e.notJoining)) continue;
    const [a, b] = k.split("\n").map(find);
    if (a !== b) up.set(a < b ? b : a, a < b ? a : b);
  }
  const groups = new Map<string, string[]>();
  for (const c of components) { const r = find(c.id); (groups.get(r) ?? groups.set(r, []).get(r)!).push(c.id); }
  // one group of everything is the system again, and says nothing
  const subsystems = [...groups.values()].filter((m) => m.length > 1 && m.length < components.length).map((m) => m.sort())
    .sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((m) => ({ id: `subsystem:${m[0].split(":")[1]}`, components: m, reason: "calls or imports link each of them to at least one other here" }));
  return { boundaries, notListed, overlaps, subsystems };
}

/** What crosses, what both sides meet in, and how much each keeps inside. It
 *  does not say why the two are apart: no fact here shows that. One line, so it
 *  names four meeting points at most. The boundary lists them all. */
function reasonFor(cross: EvidenceEdge[], common: string[], held: string[], a: number, b: number): string {
  const lines = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  const works = cross.filter((e) => e.type === "read" || e.type === "shared-write"), stores = [...new Set(works.map((e) => e.to))].sort();
  const crosses = [
    ...lines(cross.filter((e) => JOINS.has(e.type)).length, "call or import", "calls or imports"),
    ...lines(works.length, `read or write of a store the other side keeps (${stores.join(", ")})`, `reads or writes of a store the other side keeps (${stores.join(", ")})`),
    ...lines(cross.filter((e) => HOPS.has(e.type)).length, "start, HTTP call or tool call", "starts, HTTP calls or tool calls"),
  ];
  return [
    crosses.length ? `What crosses: ${crosses.join("; ")}` : "No line of evidence crosses",
    ...(held.length ? [`Both sides hold ${held.join(", ")}, and a line between that and either side is not counted as crossing`] : []),
    ...(common.length ? [`Both sides meet in ${common.slice(0, 4).join("; ")}${common.length > 4 ? `; and ${common.length - 4} more, each listed with this boundary` : ""}`] : []),
    `Lines inside that can join code: ${a} in the first, ${b} in the second`,
  ].join(". ");
}
