// BLOCKS (RoadmapV2 1B): the smallest thing a partition moves, and the graph
// between them. Two steps, both from structure and never from a name:
//   1. inside one file, symbols stand together when one calls the other or both
//      work on the one store they touch. Entry points are never joined by a
//      call here: a file of handlers can serve several responsibilities.
//   2. blocks that depend on each other in a cycle become one, so no split can
//      hide it. A cycle holding most of the project is listed and not joined.
// It also says which blocks only serve: a helper most of the project uses, a
// wrapper round an outside service, a start that hooks other files up.

import type { Block, BlockGraph, CandidateParameters, Cycle, EvidenceEdge, EvidenceGraph, Unit } from "./arch_candidates_types.ts";

/** A small union-find over any keys. */
export class Groups<K> {
  private readonly up = new Map<K, K>();
  find(k: K): K {
    let r = k;
    while (this.up.has(r)) r = this.up.get(r)!;
    while (this.up.has(k)) { const n = this.up.get(k)!; this.up.set(k, r); k = n; }
    return r;
  }
  join(a: K, b: K): void { const x = this.find(a), y = this.find(b); if (x !== y) this.up.set(y, x); }
}

export const push = <K, V>(m: Map<K, Set<V>>, k: K, v: V): void => { (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v); };

/** "Most of the project uses it, and at least three parts do." */
export const mostUse = (users: number, all: number, p: CandidateParameters): boolean => users >= p.separateParts && users > all * p.majority;

interface Touch { writes: Set<string>; reads: Set<string> }

/** Step 1: one file's symbols, joined by what they do together. */
function joinInsideFile(units: Unit[], calls: EvidenceEdge[], touches: Map<string, Touch>, p: CandidateParameters): Groups<string> {
  const g = new Groups<string>();
  const inFile = new Set(units.map((u) => u.id));
  const plain = new Set(units.filter((u) => !u.entry && u.kind !== "remainder").map((u) => u.id));
  const users = new Map<string, Set<string>>();
  for (const e of calls) if (inFile.has(e.from) && inFile.has(e.to)) push(users, e.to, e.from);
  for (const [to, from] of users) {
    if (!plain.has(to) || mostUse(from.size, units.length - 2, p)) continue; // all but itself and the remainder
    for (const f of from) if (plain.has(f)) g.join(f, to);
  }
  // the store a symbol works on: the one it writes, else the only one here it reads
  const keepers = new Map<string, string>();
  const symbols = units.filter((u) => u.kind !== "remainder" && touches.has(u.id));
  for (const u of symbols) {
    const { writes } = touches.get(u.id)!;
    if (writes.size !== 1) continue; // two stores: it works on neither alone
    const [s] = writes;
    if (keepers.has(s)) g.join(keepers.get(s)!, u.id); else keepers.set(s, u.id);
  }
  const readersOf = new Map<string, string>();
  for (const u of symbols) {
    const { writes, reads } = touches.get(u.id)!;
    if (writes.size) continue;
    const kept = [...new Set([...reads].filter((s) => keepers.has(s)).map((s) => g.find(keepers.get(s)!)))];
    if (kept.length === 1) g.join(kept[0], u.id);
    else if (!kept.length && reads.size === 1) {
      const [s] = reads;
      if (readersOf.has(s)) g.join(readersOf.get(s)!, u.id); else readersOf.set(s, u.id);
    }
  }
  // module-level code belongs with the symbols when they are one part
  const rest = units.find((u) => u.name === "module");
  const parts = new Set(units.filter((u) => u !== rest).map((u) => g.find(u.id)));
  if (rest && parts.size === 1) g.join([...parts][0], rest.id);
  return g;
}

/** Tarjan's strongly connected components, without recursion. */
export function stronglyConnected(n: number, next: (i: number) => Iterable<number>): number[][] {
  const index = new Array<number>(n).fill(-1), low = new Array<number>(n).fill(0), on = new Array<boolean>(n).fill(false);
  const stack: number[] = [], out: number[][] = [];
  let count = 0;
  for (let s = 0; s < n; s++) {
    if (index[s] !== -1) continue;
    const work: Array<{ v: number; it: Iterator<number> }> = [];
    const open = (v: number) => { index[v] = low[v] = count++; stack.push(v); on[v] = true; work.push({ v, it: next(v)[Symbol.iterator]() }); };
    open(s);
    while (work.length) {
      const top = work[work.length - 1];
      const step = top.it.next();
      if (!step.done) {
        const w = step.value;
        if (index[w] === -1) open(w); else if (on[w]) low[top.v] = Math.min(low[top.v], index[w]);
        continue;
      }
      work.pop();
      if (work.length) { const up = work[work.length - 1].v; low[up] = Math.min(low[up], low[top.v]); }
      if (low[top.v] === index[top.v]) {
        const c: number[] = [];
        let w: number;
        do { w = stack.pop()!; on[w] = false; c.push(w); } while (w !== top.v);
        out.push(c.sort((a, b) => a - b));
      }
    }
  }
  return out;
}

export function buildBlocks(ev: EvidenceGraph, p: CandidateParameters): BlockGraph {
  const joining = ev.edges.filter((e) => !e.notJoining && ev.units.has(e.to));
  const touches = new Map<string, Touch>();
  for (const [s, { writers, readers }] of ev.stores) {
    const t = (u: string) => touches.get(u) ?? touches.set(u, { writes: new Set(), reads: new Set() }).get(u)!;
    for (const u of writers) t(u).writes.add(s);
    for (const u of readers) t(u).reads.add(s);
  }
  const byFile = new Map<string, Unit[]>();
  for (const u of ev.units.values()) (byFile.get(u.file) ?? byFile.set(u.file, []).get(u.file)!).push(u);
  const callsOf = new Map<string, EvidenceEdge[]>();
  for (const e of joining) if (e.type === "call") (callsOf.get(e.file) ?? callsOf.set(e.file, []).get(e.file)!).push(e);

  // step 1
  const first: string[][] = [];
  for (const [file, units] of byFile) {
    const g = joinInsideFile(units, callsOf.get(file) ?? [], touches, p);
    const parts = new Map<string, string[]>();
    for (const u of units) { const r = g.find(u.id); (parts.get(r) ?? parts.set(r, []).get(r)!).push(u.id); }
    first.push(...parts.values());
  }
  const partOf = new Map(first.flatMap((us, i) => us.map((u): [string, number] => [u, i])));
  const isFollower = (us: string[]) => !!ev.units.get(us[0])!.follower;
  // module-level code beside several parts: which of them uses it is not shown
  const unclear = new Set(first.flatMap((us, i) => {
    const u = ev.units.get(us[0])!;
    return us.length === 1 && u.kind === "remainder" && byFile.get(u.file)!.length > 1 ? [i] : [];
  }));
  for (const e of joining) if (unclear.has(partOf.get(e.from)!)) e.notJoining = "the file holds several parts, and the code does not show which one uses it";

  // step 2
  const next = first.map(() => new Set<number>());
  for (const e of joining) {
    const a = partOf.get(e.from)!, b = partOf.get(e.to)!;
    if (a !== b && !e.notJoining && !isFollower(first[a]) && !isFollower(first[b])) next[a].add(b);
  }
  const cycles: Cycle[] = [];
  const blocks: Block[] = [];
  for (const c of stronglyConnected(first.length, (i) => next[i])) {
    const units = c.flatMap((i) => first[i]).sort();
    const keptWhole = c.length === 1 || !mostUse(c.length, first.length, p);
    if (c.length > 1) {
      const inside = new Set(units);
      cycles.push({ members: units, keptWhole, edges: joining.filter((e) => !e.notJoining && inside.has(e.from) && inside.has(e.to) && partOf.get(e.from) !== partOf.get(e.to)) });
    }
    for (const us of keptWhole ? [units] : c.map((i) => first[i])) blocks.push({ id: 0, units: us, files: [...new Set(us.map((u) => ev.units.get(u)!.file))].sort() });
  }
  blocks.sort((a, b) => (a.units[0] < b.units[0] ? -1 : 1)).forEach((b, i) => { b.id = i; });

  const blockOf = new Map(blocks.flatMap((b) => b.units.map((u): [string, number] => [u, b.id])));
  const uses = new Map<number, Set<number>>(), usedBy = new Map<number, Set<number>>();
  const followers = new Set(blocks.filter((b) => isFollower(b.units)).map((b) => b.id));
  const mounts = new Map<number, Set<string>>();
  for (const e of ev.edges) {
    const a = blockOf.get(e.from), b = blockOf.get(e.to);
    if (a === undefined || b === undefined || a === b || followers.has(a) || followers.has(b)) continue;
    if (e.notJoining) { if (e.notJoining.startsWith("it hooks up")) push(mounts, a, ev.units.get(e.to)!.file); continue; }
    push(uses, a, b);
    push(usedBy, b, a);
  }
  const writers = new Map<string, Set<number>>();
  const carriesData = new Set<number>();
  for (const [s, st] of ev.stores) {
    for (const u of st.writers) if (!followers.has(blockOf.get(u)!)) push(writers, s, blockOf.get(u)!);
    for (const u of [...st.writers, ...st.readers]) carriesData.add(blockOf.get(u)!);
  }
  const own = new Set(carriesData);
  const queue = [...carriesData];
  while (queue.length) for (const u of usedBy.get(queue.pop()!) ?? []) if (!carriesData.has(u)) { carriesData.add(u); queue.push(u); }

  const wrapperBlocks = new Set(blocks.filter((b) => !own.has(b.id) && b.files.every((f) => ev.wrappers.has(f)) && !b.units.some((u) => ev.units.get(u)!.entry)).map((b) => b.id));
  const ubiquitous = new Set(blocks.filter((b) => !carriesData.has(b.id) && mostUse(usedBy.get(b.id)?.size ?? 0, uses.size, p)).map((b) => b.id));
  return { blocks, blockOf, uses, usedBy, followers, writers, carriesData, wrapperBlocks, ubiquitous, mounts, cycles };
}
